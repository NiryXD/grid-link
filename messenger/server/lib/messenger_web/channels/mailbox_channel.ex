defmodule MessengerWeb.MailboxChannel do
  use Phoenix.Channel

  def join("mailbox:" <> fp, _, socket) do
    if fp == socket.assigns.fingerprint do
      Phoenix.PubSub.subscribe(Messenger.PubSub, "mailbox:" <> fp)
      Process.send_after(self(), :check_session, 30_000)
      {:ok, socket}
    else
      {:error, %{reason: "unauthorized"}}
    end
  end

  def handle_info(:sync_available, socket) do
    case Messenger.Auth.verify(socket.assigns.token) do
      {:ok, _} ->
        push(socket, "sync", %{})
        {:noreply, socket}

      _ ->
        {:stop, :normal, socket}
    end
  end

  def handle_info(:check_session, socket) do
    case Messenger.Auth.verify(socket.assigns.token) do
      {:ok, _} ->
        Process.send_after(self(), :check_session, 30_000)
        {:noreply, socket}

      _ ->
        {:stop, :normal, socket}
    end
  end
end
