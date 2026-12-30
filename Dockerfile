ARG NODE_VERSION=24

FROM node:${NODE_VERSION:-24}-alpine as builder

RUN apk update && apk upgrade

ENV WORKDIR="harness"

COPY . $WORKDIR/

WORKDIR $WORKDIR

# Install the dependencies from package-lock.json
# Make the workfolder available to the the 'node' user. The `node` user is built in the Node image.
RUN --mount=type=secret,id=TOKEN TOKEN=$(cat /run/secrets/TOKEN) npm ci && npm cache clean --force

# Build the harness core/server and every plugin workspace (`lib/` outputs).
RUN npm run build:plugins && npm run build && chown -R node:node .

FROM node:${NODE_VERSION:-24}-alpine AS production

RUN apk update && apk upgrade
RUN apk --no-cache add htop less grep && apk add --no-cache --upgrade bash # optional but useful

ENV WORKDIR="harness"

ENV NODE_ENV="production"

COPY --from=builder --chown=node:node $WORKDIR/lib $WORKDIR/lib/
COPY --from=builder --chown=node:node $WORKDIR/dist $WORKDIR/dist/
COPY --from=builder --chown=node:node $WORKDIR/plugins $WORKDIR/plugins/
COPY --from=builder --chown=node:node $WORKDIR/harness-plugin-sdk $WORKDIR/harness-plugin-sdk/
COPY --from=builder --chown=node:node $WORKDIR/bin $WORKDIR/bin/
COPY --from=builder --chown=node:node $WORKDIR/package*.json $WORKDIR/

USER node

WORKDIR $WORKDIR

# Install the dependencies from package-lock.json
# Make the workfolder available to the the 'node' user. The `node` user is built in the Node image.
RUN --mount=type=secret,id=TOKEN TOKEN=$(cat /run/secrets/TOKEN) npm ci --omit=dev --legacy-peer-deps && npm cache clean --force && chown -R node:node .


ENTRYPOINT ["node", "bin/server.cjs"]

LABEL name="Decaf TS Harness" description="Client-server AI harness built on decaf-ts"
