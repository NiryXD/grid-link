.PHONY: setup server client check test-e2e build-client

setup:
	cd client && npm ci
	cd server && mix setup

server:
	cd server && mix phx.server

client:
	cd client && npm run dev

check:
	cd server && mix precommit
	cd client && npm run lint && npm test && npm run build && npm run format:check

test-e2e:
	cd client && npm run test:e2e

build-client:
	cd client && npm run build
	mkdir -p server/priv/static/assets
	cp -R client/dist/assets/. server/priv/static/assets/
	cp client/dist/index.html server/priv/static/
