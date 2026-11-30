defmodule MessengerWeb.UserSocket do
  use Phoenix.Socket
  channel "mailbox:*", MessengerWeb.MailboxChannel

  def connect(%{"token" => token}, socket, _) do
    case Messenger.Auth.verify(token) do
      {:ok, fp} -> {:ok, assign(socket, fingerprint: fp, token: token)}
      _ -> :error
    end
  end

  def connect(_, _, _), do: :error
  def id(socket), do: "identity:" <> socket.assigns.fingerprint
end
