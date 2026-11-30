defmodule Messenger.Repo.Migrations.AddDisplayNameToProfiles do
  use Ecto.Migration

  def up do
    alter table(:profiles) do
      add :display_name, :text
    end

    flush()
    backfill("")
  end

  def down do
    alter table(:profiles) do
      remove :display_name
    end
  end

  defp backfill(cursor) do
    %{rows: rows} =
      repo().query!(
        "SELECT fingerprint, document FROM profiles WHERE fingerprint > $1 ORDER BY fingerprint LIMIT 100",
        [cursor]
      )

    Enum.each(rows, fn [fingerprint, document] ->
      name =
        case Jason.decode(document) do
          {:ok, %{"displayName" => name}} when is_binary(name) -> String.replace(name, <<0>>, "")
          _ -> nil
        end

      repo().query!("UPDATE profiles SET display_name = $1 WHERE fingerprint = $2", [
        name,
        fingerprint
      ])
    end)

    case List.last(rows) do
      [fingerprint, _] -> backfill(fingerprint)
      nil -> :ok
    end
  end
end
