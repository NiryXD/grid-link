defmodule Messenger.TestIdentities do
  @moduledoc false
  def fixture(name) do
    Path.join([__DIR__, "..", "fixtures", name <> ".json"]) |> File.read!() |> Jason.decode!()
  end

  def register(name) do
    fixture = fixture(name)
    {:ok, profile} = Messenger.Directory.save(fixture, :registration)
    {fixture, profile}
  end

  def sign(fixture, document) do
    dir = Path.join("/tmp", "msg-test-" <> Ecto.UUID.generate())
    File.mkdir_p!(dir)
    File.chmod!(dir, 0o700)

    try do
      key = Path.join(dir, "key.asc")
      data = Path.join(dir, "document")
      signature = Path.join(dir, "signature.asc")
      File.write!(key, fixture["private_key"])
      File.write!(data, document)

      args = [
        "--no-options",
        "--homedir",
        dir,
        "--batch",
        "--no-tty",
        "--pinentry-mode",
        "loopback",
        "--passphrase",
        "test-only-passphrase"
      ]

      {_, 0} = System.cmd("gpg", args ++ ["--import", key], stderr_to_stdout: true)

      {_, 0} =
        System.cmd("gpg", args ++ ["--armor", "--output", signature, "--detach-sign", data],
          stderr_to_stdout: true
        )

      File.read!(signature)
    after
      System.cmd("gpgconf", ["--homedir", dir, "--kill", "gpg-agent"], stderr_to_stdout: true)
      File.rm_rf!(dir)
    end
  end
end
