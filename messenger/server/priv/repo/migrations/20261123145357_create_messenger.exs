defmodule Messenger.Repo.Migrations.CreateMessenger do
  use Ecto.Migration

  def change do
    create table(:profiles, primary_key: false) do
      add :fingerprint, :string, primary_key: true, size: 40
      add :username, :string, null: false, size: 24
      add :public_key, :text, null: false
      add :document, :text, null: false
      add :signature, :text, null: false
      add :revision, :integer, null: false
      timestamps(type: :utc_datetime_usec)
    end

    create unique_index(:profiles, [:username])

    create table(:messages) do
      add :sender, references(:profiles, column: :fingerprint, type: :string), null: false
      add :recipient, references(:profiles, column: :fingerprint, type: :string), null: false
      add :message_id, :uuid, null: false
      add :ciphertext, :text, null: false
      add :inserted_at, :utc_datetime_usec, null: false
    end

    create unique_index(:messages, [:sender, :message_id])
    create index(:messages, [:sender, :id])
    create index(:messages, [:recipient, :id])

    create table(:outbox, primary_key: false) do
      add :message_id, references(:messages), primary_key: true
      add :sender, :string, null: false
      add :recipient, :string, null: false
    end
  end
end
