defmodule MessengerWeb.Authenticate do
  import Plug.Conn
  def init(opts), do: opts

  def call(conn, _) do
    with ["Bearer " <> token] <- get_req_header(conn, "authorization"),
         {:ok, fp} <- Messenger.Auth.verify(token) do
      assign(conn, :identity, fp)
    else
      _ -> conn |> put_status(401) |> Phoenix.Controller.json(%{error: "unauthorized"}) |> halt()
    end
  end
end
