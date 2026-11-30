defmodule MessengerWeb.ApiController do
  use MessengerWeb, :controller
  alias Messenger.{Auth, Directory, Messages, Profile}

  # Avoid Phoenix action logs recording ciphertext, signatures, or authentication tokens.
  def health(conn, _), do: json(conn, %{status: "ok"})
  def register(conn, params), do: profile_result(conn, Directory.save(params, :registration), 201)

  def update_profile(conn, params),
    do: profile_result(conn, Directory.save(params, conn.assigns.identity), 200)

  def search(conn, params) do
    profiles = Directory.search(Map.get(params, "q", "")) |> Enum.map(&Profile.public/1)
    json(conn, %{profiles: profiles})
  end

  def lookup(conn, %{"username" => username}), do: found(conn, Directory.lookup(username))
  def profile(conn, %{"fingerprint" => fp}), do: found(conn, Directory.get(fp))

  def challenge(conn, %{"fingerprint" => fp}) when is_binary(fp) do
    case Auth.challenge(fp) do
      {:ok, result} -> json(conn, result)
      {:error, reason} -> error(conn, 400, reason)
    end
  end

  def challenge(conn, _), do: error(conn, 400, :invalid_challenge)

  def session(conn, %{"id" => id, "signature" => signature}) do
    case Auth.login(id, signature) do
      {:ok, token} -> json(conn, %{token: token, expires_in: 3600})
      _ -> error(conn, 401, :unauthorized)
    end
  end

  def session(conn, _), do: error(conn, 400, :invalid_session)

  def sync(conn, params) do
    case Messages.sync(conn.assigns.identity, Map.get(params, "after", "0")) do
      {:ok, result} -> json(conn, result)
      {:error, reason} -> error(conn, 422, reason)
    end
  end

  def send_message(conn, params) do
    case Messages.send_message(conn.assigns.identity, params) do
      {:ok, result} -> conn |> put_status(201) |> json(result)
      {:error, reason} -> error(conn, 422, reason)
    end
  end

  defp found(conn, nil), do: error(conn, 404, :not_found)
  defp found(conn, profile), do: json(conn, Profile.public(profile))

  defp profile_result(conn, {:ok, profile}, status),
    do: conn |> put_status(status) |> json(Profile.public(profile))

  defp profile_result(conn, {:error, reason}, _), do: error(conn, 422, reason)

  defp error(conn, status, reason),
    do: conn |> put_status(status) |> json(%{error: to_string(reason)})
end
