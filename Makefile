DOCKER_USER ?= wadleo
STAGING_API_URL ?= https://staff.theafricanthinktank.com/api
PROD_API_URL ?= https://community.theafricanthinktank.com/api
STAGING_STRIPE_KEY ?= pk_test_51TrcC0PFrQabPyhVDEB07cQJLylaqBQgRTim936glLCu9ZlUJsl1V8a1CjmUrkE4O2iq7dG6lqUJ8a4CUeQQFAq500naAa01Dt
PROD_STRIPE_KEY ?= pk_live_your_production_stripe_key

.PHONY: help install-all ensure-docker dev dev-build down logs db-deploy infra-synth infra-diff infra-deploy clean \
	build-staging-api build-staging-frontend push-staging build-push-staging pull-staging deploy-staging \
	build-prod-api build-prod-frontend push-prod build-push-prod pull-prod deploy-prod \
	stripe-seed-staging stripe-seed-prod stripe-seed-dev stripe-seed-catalog

# Colors for help menu
BLUE := \033[36m
RESET := \033[0m

help:
	@echo "Usage: make [target]"
	@echo ""
	@echo "Targets:"
	@echo "  $(BLUE)install-all$(RESET)           Install dependencies for frontend, server, and infra"
	@echo "  $(BLUE)dev$(RESET)                   Start local development environment using Docker Compose"
	@echo "  $(BLUE)dev-build$(RESET)             Rebuild and start local development environment"
	@echo "  $(BLUE)down$(RESET)                  Stop local Docker Compose services"
	@echo "  $(BLUE)logs$(RESET)                  Tail logs for Docker Compose services"
	@echo "  $(BLUE)build-staging-api$(RESET)     Build Staging API Docker image"
	@echo "  $(BLUE)build-staging-frontend$(RESET) Build Staging Frontend Docker image"
	@echo "  $(BLUE)push-staging$(RESET)           Push Staging API & Frontend images to Docker Hub"
	@echo "  $(BLUE)build-push-staging$(RESET)     Build & Push both Staging images"
	@echo "  $(BLUE)pull-staging$(RESET)           Pull Staging images from Docker Hub on VM"
	@echo "  $(BLUE)deploy-staging$(RESET)         Pull and restart Staging containers on VM"
	@echo "  $(BLUE)build-prod-api$(RESET)        Build Production API Docker image"
	@echo "  $(BLUE)build-prod-frontend$(RESET)    Build Production Frontend Docker image"
	@echo "  $(BLUE)push-prod$(RESET)              Push Production API & Frontend images to Docker Hub"
	@echo "  $(BLUE)build-push-prod$(RESET)        Build & Push both Production images"
	@echo "  $(BLUE)pull-prod$(RESET)              Pull Production images from Docker Hub on VM"
	@echo "  $(BLUE)deploy-prod$(RESET)            Pull and restart Production containers on VM"
	@echo "  $(BLUE)db-deploy$(RESET)             Run backend production database migration/sync script"
	@echo "  $(BLUE)stripe-seed-staging$(RESET)   Seed Stripe catalog inside Staging container on VM"
	@echo "  $(BLUE)stripe-seed-prod$(RESET)      Seed Stripe catalog inside Production container on VM"
	@echo "  $(BLUE)stripe-seed-dev$(RESET)       Seed Stripe catalog inside local dev container"
	@echo "  $(BLUE)infra-synth$(RESET)           Synthesize AWS CDK CloudFormation template"
	@echo "  $(BLUE)infra-diff$(RESET)            Compare local AWS CDK changes with deployed stack"
	@echo "  $(BLUE)infra-deploy$(RESET)          Deploy the AWS CDK infrastructure stack"
	@echo "  $(BLUE)clean$(RESET)                 Remove node_modules and build artifacts across directories"

install-all:
	@echo "Installing dependencies..."
	cd frontend && pnpm install
	cd server && pnpm install
	cd infra && pnpm install

ensure-docker:
	@if ! docker info >/dev/null 2>&1; then \
		echo "Docker daemon is not running. Starting Docker..."; \
		if [ "$$(uname)" = "Darwin" ]; then \
			open -a Docker; \
		elif command -v systemctl >/dev/null 2>&1; then \
			sudo systemctl start docker; \
		else \
			echo "Unable to start Docker automatically. Please start Docker manually."; \
			exit 1; \
		fi; \
		echo "Waiting for Docker daemon to initialize..."; \
		counter=0; \
		while ! docker info >/dev/null 2>&1; do \
			sleep 1; \
			counter=$$((counter + 1)); \
			if [ $$counter -ge 60 ]; then \
				echo "Timed out waiting for Docker daemon to start."; \
				exit 1; \
			fi; \
		done; \
		echo "Docker is ready."; \
	fi

dev: ensure-docker
	docker compose -f docker-compose.dev.yml up

dev-build: ensure-docker
	docker compose -f docker-compose.dev.yml up --build --renew-anon-volumes

down:
	docker compose -f docker-compose.dev.yml down

logs:
	docker compose -f docker-compose.dev.yml logs -f

# --- Staging Build & Push Targets ---
build-staging-api:
	DOCKER_BUILDKIT=1 docker build --progress=plain --platform linux/amd64 -t $(DOCKER_USER)/tatt-api:staging -f server/Dockerfile ./server

build-staging-frontend:
	DOCKER_BUILDKIT=1 docker build --progress=plain --platform linux/amd64 \
		--build-arg NEXT_PUBLIC_API_URL="$(STAGING_API_URL)" \
		--build-arg NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="$(STAGING_STRIPE_KEY)" \
		--build-arg NEXT_PUBLIC_SENTRY_DSN="$(NEXT_PUBLIC_SENTRY_DSN)" \
		--build-arg NEXT_PUBLIC_SENTRY_ENVIRONMENT="$(NEXT_PUBLIC_SENTRY_ENVIRONMENT)" \
		--build-arg SENTRY_DSN="$(SENTRY_DSN)" \
		--build-arg SENTRY_ENVIRONMENT="$(SENTRY_ENVIRONMENT)" \
		-t $(DOCKER_USER)/tatt-frontend:staging \
		-f frontend/Dockerfile ./frontend

push-staging:
	docker push $(DOCKER_USER)/tatt-api:staging
	docker push $(DOCKER_USER)/tatt-frontend:staging

build-push-staging: build-staging-api build-staging-frontend push-staging

pull-staging:
	docker pull $(DOCKER_USER)/tatt-api:staging
	docker pull $(DOCKER_USER)/tatt-frontend:staging

deploy-staging: pull-staging
	docker compose --env-file .env -p tatt-staging -f docker-compose.ec2.yml up -d --force-recreate

# --- Production Build & Push Targets ---
build-prod-api:
	DOCKER_BUILDKIT=1 docker build --progress=plain --platform linux/amd64 -t $(DOCKER_USER)/tatt-api:production -f server/Dockerfile ./server

build-prod-frontend:
	DOCKER_BUILDKIT=1 docker build --progress=plain --platform linux/amd64 \
		--build-arg NEXT_PUBLIC_API_URL="$(PROD_API_URL)" \
		--build-arg NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="$(PROD_STRIPE_KEY)" \
		-t $(DOCKER_USER)/tatt-frontend:production \
		-f frontend/Dockerfile ./frontend

push-prod:
	docker push $(DOCKER_USER)/tatt-api:production
	docker push $(DOCKER_USER)/tatt-frontend:production

build-push-prod: build-prod-api build-prod-frontend push-prod

pull-prod:
	docker pull $(DOCKER_USER)/tatt-api:production
	docker pull $(DOCKER_USER)/tatt-frontend:production

deploy-prod: pull-prod
	docker compose --env-file .env.production -p tatt-production -f docker-compose.ksd.yml up -d --force-recreate

db-deploy:
	cd server && pnpm run db:deploy

harvest-jobs:
	cd server && pnpm run db:harvest-jobs

harvest-jobs-staging:
	docker exec -it tatt-api-ec2 npm run db:harvest-jobs

harvest-jobs-prod:
	docker exec -it tatt-api-production npm run db:harvest-jobs

stripe-seed-catalog:
	cd server && pnpm run stripe:seed-catalog

stripe-seed-staging:
	docker exec -it tatt-api-ec2 npm run stripe:seed-catalog

stripe-seed-prod:
	docker exec -it tatt-api-production npm run stripe:seed-catalog

stripe-seed-dev:
	docker exec -it tatt-api-dev pnpm run stripe:seed-catalog

infra-synth:
	cd infra && pnpm cdk synth

infra-diff:
	cd infra && pnpm cdk diff

infra-deploy:
	cd infra && pnpm cdk deploy

clean:
	@echo "Cleaning up build artifacts and dependencies..."
	rm -rf frontend/node_modules frontend/.next
	rm -rf server/node_modules server/dist
	rm -rf infra/node_modules infra/cdk.out
