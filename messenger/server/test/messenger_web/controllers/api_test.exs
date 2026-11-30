defmodule MessengerWeb.ApiTest do
  use MessengerWeb.ConnCase
  import Messenger.TestIdentities

  test "private endpoints reject anonymous and forged sessions", %{conn: conn} do
    assert conn |> get("/api/messages") |> json_response(401) == %{"error" => "unauthorized"}

    conn =
      build_conn() |> put_req_header("authorization", "Bearer forged") |> get("/api/messages")

    assert json_response(conn, 401)["error"] == "unauthorized"
  end

  test "registration verifies the exact document before storing it", %{conn: conn} do
    alice = fixture("alice")

    assert conn
           |> post("/api/profiles", Map.put(alice, "document", alice["document"] <> "changed"))
           |> json_response(422)

    conn = build_conn() |> post("/api/profiles", Map.drop(alice, ["private_key"]))
    result = json_response(conn, 201)
    assert result["fingerprint"] == alice["fingerprint"]
    refute Map.has_key?(result, "private_key")
    assert build_conn() |> get("/api/profiles/by-username/alice") |> json_response(200) == result
  end

  test "request limits bound unauthenticated work", %{conn: conn} do
    remote = {10, 99, 98, 97}

    for _ <- 1..30 do
      response = %{conn | remote_ip: remote} |> post("/api/auth/challenge", %{})
      assert response.status == 400
    end

    response = %{conn | remote_ip: remote} |> post("/api/auth/challenge", %{})
    assert response.status == 429
  end

  test "search returns signed profiles for display-name and username matches", %{conn: conn} do
    {identity, _} = register("alice")
    response = conn |> get("/api/profiles/search", %{q: "ALICE"}) |> json_response(200)

    assert [%{"fingerprint" => fingerprint, "document" => document, "signature" => signature}] =
             response["profiles"]

    assert fingerprint == identity["fingerprint"]
    assert document == identity["document"]
    assert signature == identity["signature"]

    assert build_conn() |> get("/api/profiles/search", %{q: "%"}) |> json_response(200) == %{
             "profiles" => []
           }
  end
end
