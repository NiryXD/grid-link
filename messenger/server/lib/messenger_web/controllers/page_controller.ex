defmodule MessengerWeb.PageController do
  use MessengerWeb, :controller

  def index(conn, _) do
    path = Application.app_dir(:messenger, "priv/static/index.html")

    if File.exists?(path) do
      conn |> put_resp_content_type("text/html") |> send_file(200, path)
    else
      conn
      |> put_status(503)
      |> json(%{
        error:
          "Build the client first: make build-client. For development open http://127.0.0.1:5173"
      })
    end
  end
end
