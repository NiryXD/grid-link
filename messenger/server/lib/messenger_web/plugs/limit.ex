defmodule MessengerWeb.Limit do
  import Plug.Conn
  def init(opts), do: opts

  def call(conn, _) do
    # remote_ip comes from the socket; do not trust arbitrary forwarded headers.
    identity = conn.assigns[:identity] || conn.remote_ip
    limit = if conn.method == "GET", do: 300, else: 30

    if Messenger.RateLimit.allow?({identity, conn.method}, limit) do
      conn
    else
      conn |> put_status(429) |> Phoenix.Controller.json(%{error: "rate_limited"}) |> halt()
    end
  end
end
