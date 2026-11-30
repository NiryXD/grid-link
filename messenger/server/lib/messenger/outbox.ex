defmodule Messenger.Outbox do
  use GenServer
  alias Messenger.Repo
  def start_link(_), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

  def init(state) do
    if Application.get_env(:messenger, :outbox_enabled, true),
      do: Process.send_after(self(), :drain, 1000)

    {:ok, state}
  end

  def handle_info(:drain, state) do
    try do
      drain()
    rescue
      error ->
        require Logger
        Logger.warning("Outbox retry: #{Exception.message(error)}")
    after
      Process.send_after(self(), :drain, 1000)
    end

    {:noreply, state}
  end

  def drain do
    Repo.transaction(fn ->
      %{rows: rows} =
        Repo.query!(
          "SELECT message_id, sender, recipient FROM outbox ORDER BY message_id LIMIT 100 FOR UPDATE SKIP LOCKED"
        )

      Enum.each(rows, fn [id, sender, recipient] ->
        Enum.each([sender, recipient], fn fp ->
          Phoenix.PubSub.broadcast(Messenger.PubSub, "mailbox:" <> fp, :sync_available)
        end)

        Repo.query!("DELETE FROM outbox WHERE message_id=$1", [id])
      end)

      length(rows)
    end)
  end
end
