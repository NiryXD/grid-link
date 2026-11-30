defmodule Messenger.Directory do
  alias Messenger.{Crypto, Profile, Repo}
  import Ecto.Query

  def get(fingerprint), do: Repo.get(Profile, fingerprint)
  def lookup(username), do: Repo.get_by(Profile, username: String.downcase(username))

  def search(input) when is_binary(input) do
    input = String.trim(input)

    {include_display, query} =
      case input do
        "@" <> username -> {false, username}
        _ -> {true, input}
      end

    if String.length(query) in 1..64 and byte_size(query) <= 256 do
      from(p in Profile,
        where:
          fragment("strpos(lower(coalesce(?, '')), lower(?)) > 0", p.username, ^query) or
            (^include_display and
               fragment(
                 "strpos(lower(coalesce(?, '')), lower(?)) > 0",
                 p.display_name,
                 ^query
               )),
        order_by: [
          asc:
            fragment(
              "CASE WHEN lower(coalesce(?, '')) = lower(?) THEN 0 ELSE 1 END",
              p.username,
              ^query
            ),
          asc: p.username,
          asc: p.fingerprint
        ],
        limit: 20
      )
      |> Repo.all()
    else
      []
    end
  end

  def search(_), do: []

  def save(%{"document" => document, "signature" => signature, "public_key" => key}, actor)
      when is_binary(document) and is_binary(signature) and is_binary(key) do
    with {:ok, data} <- Jason.decode(document),
         :ok <- validate(data),
         fingerprint = data["identityFingerprint"],
         true <- actor == :registration or actor == fingerprint,
         {:ok, ^fingerprint} <- Crypto.verify(key, document, signature, fingerprint) do
      Repo.transaction(fn ->
        # Serializes both registration and updates of this identity.
        Repo.query!("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [fingerprint])
        existing = get(fingerprint)
        expected = if existing, do: existing.revision + 1, else: 1
        previous = if existing, do: hash(existing.document), else: nil

        cond do
          actor == :registration and existing != nil ->
            Repo.rollback(:identity_exists)

          actor != :registration and existing == nil ->
            Repo.rollback(:not_found)

          data["revision"] != expected or data["previousProfileHash"] != previous ->
            Repo.rollback(:stale_profile)

          existing != nil and existing.public_key != key ->
            Repo.rollback(:key_change)

          true ->
            attrs = %{
              username: data["username"],
              display_name: data["displayName"],
              document: document,
              signature: signature,
              revision: expected
            }

            profile = existing || %Profile{fingerprint: fingerprint, public_key: key}

            case Repo.insert_or_update(Profile.changeset(profile, attrs)) do
              {:ok, profile} -> profile
              {:error, _} -> Repo.rollback(:username_taken)
            end
        end
      end)
    else
      _ -> {:error, :invalid_profile}
    end
  end

  def save(_, _), do: {:error, :invalid_profile}

  def hash(document), do: :crypto.hash(:sha256, document) |> Base.encode16(case: :lower)

  defp validate(%{
         "type" => "messenger.profile",
         "version" => 1,
         "identityFingerprint" => fp,
         "revision" => revision,
         "previousProfileHash" => previous,
         "username" => username,
         "displayName" => name,
         "status" => status,
         "avatar" => avatar
       }) do
    valid =
      is_binary(fp) and Regex.match?(~r/\A[A-F0-9]{40}\z/, fp) and
        is_integer(revision) and revision > 0 and revision < 2_147_483_647 and
        (is_nil(previous) or
           (is_binary(previous) and Regex.match?(~r/\A[a-f0-9]{64}\z/, previous))) and
        (is_nil(username) or
           (is_binary(username) and Regex.match?(~r/\A[a-z0-9_]{3,24}\z/, username))) and
        (is_nil(name) or
           (is_binary(name) and not String.contains?(name, <<0>>) and String.length(name) in 1..64)) and
        (is_nil(status) or (is_binary(status) and String.length(status) <= 160)) and
        valid_avatar?(avatar)

    if valid, do: :ok, else: {:error, :schema}
  end

  defp validate(_), do: {:error, :schema}

  # The signed profile embeds the image bytes so substitutions are detectable without trusting a URL.
  defp valid_avatar?(nil), do: true

  defp valid_avatar?(value) when is_binary(value),
    do:
      byte_size(value) <= 350_000 and
        Regex.match?(~r/\Adata:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+\z/, value)

  defp valid_avatar?(_), do: false
end
