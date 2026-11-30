defmodule Messenger.CoreTest do
  use Messenger.DataCase
  alias Messenger.{Auth, Crypto, Directory, Messages, Outbox, Repo}
  import Messenger.TestIdentities

  test "OpenPGP.js RSA-4096 signatures interoperate with isolated GnuPG verification" do
    alice = fixture("alice")
    assert {:ok, fp} = Crypto.verify(alice["public_key"], alice["document"], alice["signature"])
    assert fp == alice["fingerprint"]

    assert {:error, _} =
             Crypto.verify(
               alice["public_key"],
               alice["document"] <> "tampered",
               alice["signature"]
             )

    assert {:error, _} =
             Crypto.verify(fixture("bob")["public_key"], alice["document"], alice["signature"])

    assert {:error, _} = Crypto.verify(alice["public_key"], alice["document"], "")

    assert {:error, _} =
             Crypto.verify(alice["private_key"], alice["document"], alice["signature"])
  end

  test "signed profiles enforce ownership, username uniqueness, revisions and hash chains" do
    {alice, profile} = register("alice")
    assert {:error, :identity_exists} = Directory.save(alice, :registration)
    assert {:error, :invalid_profile} = Directory.save(alice, fixture("bob")["fingerprint"])
    assert {:error, :stale_profile} = Directory.save(alice, profile.fingerprint)
    data = Jason.decode!(alice["document"])

    document =
      Jason.encode!(%{
        data
        | "revision" => 2,
          "previousProfileHash" => Directory.hash(alice["document"]),
          "displayName" => "Alice updated"
      })

    updated = %{alice | "document" => document, "signature" => sign(alice, document)}
    assert {:ok, saved} = Directory.save(updated, profile.fingerprint)
    assert saved.revision == 2
    assert {:error, :stale_profile} = Directory.save(alice, profile.fingerprint)
    assert Directory.lookup("ALICE").fingerprint == profile.fingerprint

    document =
      Jason.encode!(%{data | "revision" => 3, "previousProfileHash" => String.duplicate("0", 64)})

    assert {:error, :stale_profile} =
             Directory.save(
               %{alice | "document" => document, "signature" => sign(alice, document)},
               profile.fingerprint
             )
  end

  test "another key cannot claim an existing username" do
    {_, alice} = register("alice")
    {bob, profile} = register("bob")
    data = Jason.decode!(bob["document"])

    document =
      Jason.encode!(%{
        data
        | "username" => alice.username,
          "revision" => 2,
          "previousProfileHash" => Directory.hash(bob["document"])
      })

    assert {:error, :username_taken} =
             Directory.save(
               %{bob | "document" => document, "signature" => sign(bob, document)},
               profile.fingerprint
             )

    assert Directory.get(profile.fingerprint).username == "bob"
  end

  test "public key identities need no username or personal profile fields" do
    for name <- ["alice", "bob"] do
      identity = fixture(name)
      data = Jason.decode!(identity["document"])

      document =
        Jason.encode!(%{
          data
          | "username" => nil,
            "displayName" => nil,
            "status" => nil,
            "avatar" => nil
        })

      assert {:ok, profile} =
               Directory.save(
                 %{identity | "document" => document, "signature" => sign(identity, document)},
                 :registration
               )

      assert profile.username == nil
    end
  end

  test "people search matches signed usernames and display names without assuming names are unique" do
    {_, alice} = register("alice")
    {bob, bob_profile} = register("bob")
    data = Jason.decode!(bob["document"])

    document =
      Jason.encode!(%{
        data
        | "displayName" => "Alice",
          "revision" => 2,
          "previousProfileHash" => Directory.hash(bob["document"])
      })

    assert {:ok, _} =
             Directory.save(
               %{bob | "document" => document, "signature" => sign(bob, document)},
               bob_profile.fingerprint
             )

    results = Directory.search("ALICE")
    assert Enum.map(results, & &1.fingerprint) == [alice.fingerprint, bob_profile.fingerprint]
    assert Enum.map(Directory.search("@alice"), & &1.fingerprint) == [alice.fingerprint]

    assert Enum.map(Directory.search("lic"), & &1.fingerprint) |> Enum.sort() ==
             Enum.sort([alice.fingerprint, bob_profile.fingerprint])

    assert Directory.search("%") == []
    assert Directory.search("' OR 1=1") == []
    assert Directory.search("") == []
    assert Directory.search(String.duplicate("a", 65)) == []

    document =
      Jason.encode!(%{
        data
        | "displayName" => nil,
          "revision" => 3,
          "previousProfileHash" => Directory.hash(document)
      })

    assert {:ok, _} =
             Directory.save(
               %{bob | "document" => document, "signature" => sign(bob, document)},
               bob_profile.fingerprint
             )

    assert Enum.map(Directory.search("Alice"), & &1.fingerprint) == [alice.fingerprint]
  end

  test "authentication requires a signed, single-use challenge" do
    {alice, profile} = register("alice")
    {:ok, challenge} = Auth.challenge(profile.fingerprint)
    signature = sign(alice, challenge.document)
    assert {:ok, token} = Auth.login(challenge.id, signature)
    assert {:ok, fp} = Auth.verify(token)
    assert fp == profile.fingerprint
    assert {:error, :unauthorized} = Auth.login(challenge.id, signature)
    {:ok, challenge} = Auth.challenge(profile.fingerprint)

    assert {:error, :unauthorized} =
             Auth.login(challenge.id, sign(fixture("bob"), challenge.document))

    assert {:error, _} = Auth.verify(token <> "tampered")
  end

  test "history survives delivery, stays scoped to participants and retries are idempotent" do
    {_, alice} = register("alice")
    {_, bob} = register("bob")
    {_, eve} = register("eve")

    attrs = %{
      "recipient" => bob.fingerprint,
      "message_id" => Ecto.UUID.generate(),
      "ciphertext" => "-----BEGIN PGP MESSAGE-----" <> String.duplicate("x", 100)
    }

    assert {:ok, sent} = Messages.send_message(alice.fingerprint, attrs)
    assert {:ok, ^sent} = Messages.send_message(alice.fingerprint, attrs)

    assert {:error, :message_conflict} =
             Messages.send_message(alice.fingerprint, %{
               attrs
               | "ciphertext" => attrs["ciphertext"] <> "different"
             })

    assert {:ok, %{messages: [_], next_cursor: cursor}} = Messages.sync(bob.fingerprint, "0")
    assert {:ok, %{messages: [_]}} = Messages.sync(alice.fingerprint, "0")
    assert {:ok, %{messages: []}} = Messages.sync(eve.fingerprint, "0")
    assert {:ok, %{messages: []}} = Messages.sync(bob.fingerprint, cursor)
    assert {:error, :invalid_cursor} = Messages.sync(bob.fingerprint, "-1")
    assert {:error, :invalid_cursor} = Messages.sync(bob.fingerprint, "9223372036854775808")
    Phoenix.PubSub.subscribe(Messenger.PubSub, "mailbox:" <> bob.fingerprint)
    assert {:ok, 1} = Outbox.drain()
    assert_receive :sync_available
    assert %{rows: [[0]]} = Repo.query!("SELECT count(*) FROM outbox")
    assert {:ok, %{messages: [_]}} = Messages.sync(bob.fingerprint, "0")
    assert {:ok, 0} = Outbox.drain()
  end
end
