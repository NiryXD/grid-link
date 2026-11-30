defmodule Messenger.Messages do
  alias Messenger.{Directory, Repo}

  def send_message(sender, %{
        "recipient" => recipient,
        "message_id" => message_id,
        "ciphertext" => ciphertext
      })
      when is_binary(recipient) and is_binary(message_id) and is_binary(ciphertext) do
    with {:ok, _} <- Ecto.UUID.cast(message_id),
         true <- recipient != sender,
         profile when not is_nil(profile) <- Directory.get(recipient),
         true <-
           byte_size(ciphertext) in 50..131_072 and
             String.starts_with?(ciphertext, "-----BEGIN PGP MESSAGE-----") do
      Repo.transaction(fn ->
        # Lock each mailbox before allocating a cursor. A later committed message cannot
        # overtake an earlier uncommitted message for either participant.
        Enum.sort([sender, recipient])
        |> Enum.each(fn fp ->
          Repo.query!("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [fp])
        end)

        result =
          Repo.query!(
            """
            INSERT INTO messages (sender, recipient, message_id, ciphertext, inserted_at)
            VALUES ($1, $2, $3::text::uuid, $4, NOW())
            ON CONFLICT (sender, message_id) DO NOTHING RETURNING id
            """,
            [sender, recipient, message_id, ciphertext]
          )

        case result.rows do
          [[id]] ->
            Repo.query!(
              "INSERT INTO outbox (message_id, sender, recipient) VALUES ($1, $2, $3)",
              [id, sender, recipient]
            )

            %{cursor: to_string(id)}

          [] ->
            %{rows: [[id, stored_recipient, stored_ciphertext]]} =
              Repo.query!(
                "SELECT id, recipient, ciphertext FROM messages WHERE sender=$1 AND message_id=$2::text::uuid",
                [sender, message_id]
              )

            if stored_recipient == recipient and stored_ciphertext == ciphertext do
              %{cursor: to_string(id)}
            else
              Repo.rollback(:message_conflict)
            end
        end
      end)
    else
      _ -> {:error, :invalid_message}
    end
  end

  def send_message(_, _), do: {:error, :invalid_message}

  def sync(fingerprint, cursor) when is_binary(cursor) do
    with {number, ""} when number >= 0 and number < 9_223_372_036_854_775_807 <-
           Integer.parse(cursor) do
      result =
        Repo.query!(
          """
          SELECT id, sender, recipient, message_id::text, ciphertext FROM messages
          WHERE (sender=$1 OR recipient=$1) AND id > $2 ORDER BY id LIMIT 100
          """,
          [fingerprint, number]
        )

      messages =
        Enum.map(result.rows, fn [id, sender, recipient, message_id, ciphertext] ->
          %{
            cursor: to_string(id),
            sender: sender,
            recipient: recipient,
            message_id: message_id,
            ciphertext: ciphertext
          }
        end)

      next =
        case List.last(messages) do
          nil -> cursor
          message -> message.cursor
        end

      {:ok, %{messages: messages, next_cursor: next, has_more: length(messages) == 100}}
    else
      _ -> {:error, :invalid_cursor}
    end
  end

  def sync(_, _), do: {:error, :invalid_cursor}
end
