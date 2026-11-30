defmodule Messenger.Auth do
  use GenServer
  alias Messenger.{Crypto, Directory}
  @ttl 300
  @session_ttl 3600

  def start_link(_), do: GenServer.start_link(__MODULE__, %{}, name: __MODULE__)
  def init(state), do: {:ok, state}

  def challenge(fingerprint) do
    if Directory.get(fingerprint) do
      GenServer.call(__MODULE__, {:challenge, fingerprint})
    else
      {:error, :not_found}
    end
  end

  def login(id, signature) when is_binary(id) and is_binary(signature) do
    # Consume before verification, so one challenge can never mint multiple sessions.
    with {:ok, fp, document} <- GenServer.call(__MODULE__, {:consume, id}),
         profile when not is_nil(profile) <- Directory.get(fp),
         {:ok, ^fp} <- Crypto.verify(profile.public_key, document, signature, fp) do
      {:ok, Phoenix.Token.sign(MessengerWeb.Endpoint, "session:v1", fp)}
    else
      _ -> {:error, :unauthorized}
    end
  end

  def login(_, _), do: {:error, :unauthorized}

  def verify(token),
    do: Phoenix.Token.verify(MessengerWeb.Endpoint, "session:v1", token, max_age: @session_ttl)

  def handle_call({:challenge, fp}, _from, state) do
    now = System.system_time(:second)
    state = Map.reject(state, fn {_, {_, _, expiry}} -> expiry <= now end)

    if map_size(state) >= 5000 do
      {:reply, {:error, :busy}, state}
    else
      id = Base.url_encode64(:crypto.strong_rand_bytes(32), padding: false)

      document =
        Jason.encode!(%{
          type: "messenger.auth",
          version: 1,
          fingerprint: fp,
          nonce: id,
          expiresAt: now + @ttl
        })

      {:reply, {:ok, %{id: id, document: document}},
       Map.put(state, id, {fp, document, now + @ttl})}
    end
  end

  def handle_call({:consume, id}, _from, state) do
    {entry, state} = Map.pop(state, id)

    result =
      case entry do
        {fp, document, expiry} ->
          if expiry > System.system_time(:second),
            do: {:ok, fp, document},
            else: {:error, :expired}

        _ ->
          {:error, :missing}
      end

    {:reply, result, state}
  end
end
