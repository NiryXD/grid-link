defmodule Messenger.Profile do
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:fingerprint, :string, autogenerate: false}
  schema "profiles" do
    field :username, :string
    field :display_name, :string
    field :public_key, :string
    field :document, :string
    field :signature, :string
    field :revision, :integer
    timestamps(type: :utc_datetime_usec)
  end

  def changeset(profile, attrs) do
    profile
    |> cast(attrs, [:username, :display_name, :document, :signature, :revision])
    |> validate_required([:document, :signature, :revision])
    |> unique_constraint(:username)
    |> unique_constraint(:fingerprint, name: :profiles_pkey)
  end

  def public(profile) do
    Map.take(profile, [:fingerprint, :public_key, :document, :signature])
  end
end
