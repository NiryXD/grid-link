defmodule Messenger.Repo.Migrations.MakeProfileNamesOptional do
  use Ecto.Migration

  def change do
    alter table(:profiles) do
      modify :username, :string, size: 24, null: true, from: {:string, [size: 24, null: false]}
    end
  end
end
