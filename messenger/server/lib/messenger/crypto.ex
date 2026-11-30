defmodule Messenger.Crypto do
  @moduledoc "OpenPGP verification using bounded GnuPG subprocesses and disposable keyrings."

  def verify(public_key, document, signature, expected \\ nil)

  def verify(public_key, document, signature, expected)
      when is_binary(public_key) and is_binary(document) and is_binary(signature) do
    if not String.starts_with?(public_key, "-----BEGIN PGP PUBLIC KEY BLOCK-----") or
         not String.starts_with?(signature, "-----BEGIN PGP SIGNATURE-----") or
         byte_size(public_key) > 32_768 or byte_size(document) > 600_000 or
         byte_size(signature) > 16_384 do
      {:error, :invalid_signature}
    else
      # Each task owns its directory. A killed or failed subprocess cannot change a shared keyring.
      dir =
        Path.join(
          System.tmp_dir!(),
          "messenger-" <> Base.url_encode64(:crypto.strong_rand_bytes(18), padding: false)
        )

      File.mkdir_p!(dir)
      File.chmod!(dir, 0o700)

      try do
        File.write!(Path.join(dir, "key.asc"), public_key)
        File.write!(Path.join(dir, "document"), document)
        File.write!(Path.join(dir, "signature.asc"), signature)

        base = [
          "--no-options",
          "--homedir",
          dir,
          "--batch",
          "--no-tty",
          "--no-autostart",
          "--no-auto-key-retrieve",
          "--auto-key-locate",
          "clear"
        ]

        with {_, 0} <- run(base ++ ["--import", Path.join(dir, "key.asc")]),
             {listing, 0} <- run(base ++ ["--with-colons", "--list-keys"]),
             {:ok, fingerprint} <- identity(listing),
             true <- is_nil(expected) or fingerprint == expected,
             {status, 0} <-
               run(
                 base ++
                   [
                     "--status-fd",
                     "1",
                     "--verify",
                     Path.join(dir, "signature.asc"),
                     Path.join(dir, "document")
                   ]
               ),
             true <- valid_signer?(status, fingerprint) do
          {:ok, fingerprint}
        else
          _ -> {:error, :invalid_signature}
        end
      after
        File.rm_rf(dir)
      end
    end
  rescue
    _ -> {:error, :invalid_signature}
  end

  def verify(_, _, _, _), do: {:error, :invalid_signature}

  defp identity(listing) do
    rows = listing |> String.split("\n", trim: true) |> Enum.map(&String.split(&1, ":"))
    primaries = Enum.filter(rows, &(hd(&1) == "pub"))
    fingerprint = Enum.find_value(rows, fn row -> if hd(row) == "fpr", do: Enum.at(row, 9) end)

    case primaries do
      [["pub", validity, "4096", "1" | _]] when validity not in ["r", "e", "d"] ->
        if is_binary(fingerprint), do: {:ok, fingerprint}, else: {:error, :key}

      _ ->
        {:error, :key}
    end
  end

  defp valid_signer?(status, fingerprint) do
    # VALIDSIG contains the signing fingerprint and, for a subkey, its primary fingerprint.
    valid =
      String.split(status, "\n") |> Enum.filter(&String.starts_with?(&1, "[GNUPG:] VALIDSIG "))

    length(valid) == 1 and
      Enum.any?(valid, fn line ->
        parts = String.split(line)
        Enum.at(parts, 2) == fingerprint or List.last(parts) == fingerprint
      end)
  end

  defp run(args) do
    executable = System.find_executable("gpg") || raise "GnuPG is required"

    port =
      Port.open({:spawn_executable, executable}, [
        :binary,
        :exit_status,
        :stderr_to_stdout,
        args: args
      ])

    deadline = System.monotonic_time(:millisecond) + 5_000
    collect(port, "", deadline)
  end

  defp collect(port, output, deadline) do
    remaining = max(0, deadline - System.monotonic_time(:millisecond))

    receive do
      {^port, {:data, data}} when byte_size(output) + byte_size(data) <= 128_000 ->
        collect(port, output <> data, deadline)

      {^port, {:exit_status, code}} ->
        {output, code}

      {^port, {:data, _}} ->
        Port.close(port)
        {"", 1}
    after
      remaining ->
        Port.close(port)
        {"", 1}
    end
  end
end
