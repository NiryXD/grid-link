defmodule Messenger.Application do
  # See https://elixir.hexdocs.pm/Application.html
  # for more information on OTP Applications
  @moduledoc false

  use Application

  @impl true
  def start(_type, _args) do
    children = [
      MessengerWeb.Telemetry,
      Messenger.Repo,
      {DNSCluster, query: Application.get_env(:messenger, :dns_cluster_query) || :ignore},
      {Phoenix.PubSub, name: Messenger.PubSub},
      Messenger.Auth,
      Messenger.RateLimit,
      Messenger.Outbox,
      # Start to serve requests, typically the last entry
      MessengerWeb.Endpoint
    ]

    # See https://elixir.hexdocs.pm/Supervisor.html
    # for other strategies and supported options
    opts = [strategy: :one_for_one, name: Messenger.Supervisor]
    Supervisor.start_link(children, opts)
  end

  # Tell Phoenix to update the endpoint configuration
  # whenever the application is updated.
  @impl true
  def config_change(changed, _new, removed) do
    MessengerWeb.Endpoint.config_change(changed, removed)
    :ok
  end
end
