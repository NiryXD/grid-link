defmodule Messenger.RateLimit do
  @moduledoc "Per-node fixed-window limits. Deploy behind a shared edge limiter when scaling out."
  use GenServer
  def start_link(_), do: GenServer.start_link(__MODULE__, %{}, name: __MODULE__)
  def init(state), do: {:ok, state}
  def allow?(key, limit), do: GenServer.call(__MODULE__, {:allow, key, limit})

  def handle_call({:allow, key, limit}, _, state) do
    window = div(System.monotonic_time(:second), 60)
    state = Map.reject(state, fn {_, {w, _}} -> w != window end)
    {_, count} = Map.get(state, key, {window, 0})

    if count < limit and map_size(state) < 20_000 do
      {:reply, true, Map.put(state, key, {window, count + 1})}
    else
      {:reply, false, state}
    end
  end
end
