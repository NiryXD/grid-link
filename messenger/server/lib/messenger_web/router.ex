defmodule MessengerWeb.Router do
  use MessengerWeb, :router

  get "/", MessengerWeb.PageController, :index

  pipeline :api do
    plug :accepts, ["json"]
    plug MessengerWeb.Limit
  end

  pipeline :authenticated do
    plug MessengerWeb.Authenticate
  end

  scope "/api", MessengerWeb do
    pipe_through :api
    get "/health", ApiController, :health
    post "/profiles", ApiController, :register
    get "/profiles/search", ApiController, :search
    get "/profiles/by-username/:username", ApiController, :lookup
    get "/profiles/:fingerprint", ApiController, :profile
    post "/auth/challenge", ApiController, :challenge
    post "/auth/session", ApiController, :session
  end

  scope "/api", MessengerWeb do
    pipe_through [:authenticated, :api]
    put "/profile", ApiController, :update_profile
    get "/messages", ApiController, :sync
    post "/messages", ApiController, :send_message
  end
end
