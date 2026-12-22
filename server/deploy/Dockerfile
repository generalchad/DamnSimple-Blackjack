# The deployable image: the service from server/Dockerfile plus the built page, so one tag always
# holds a page and a service that speak the same protocol. Build context is the Git root, after
# `npm run build` in DamnSimple-Blackjack/.
ARG SERVICE_IMAGE
FROM ${SERVICE_IMAGE}

COPY DamnSimple-Blackjack/dist/ /app/site/
