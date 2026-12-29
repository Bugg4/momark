import { extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { net, protocol } from 'electron'
import { ASSET_SCHEME } from '../shared/api'

export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']

/** Must run before the app is ready. */
export function declareAssetScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: ASSET_SCHEME, privileges: { standard: true, secure: true } }])
}

/** Serves momark-asset://local/<encoded absolute path>, for images only. */
export function serveAssets() {
  protocol.handle(ASSET_SCHEME, (request) => {
    const path = decodeURIComponent(new URL(request.url).pathname.slice(1))
    if (!IMAGE_EXTENSIONS.includes(extname(path).slice(1).toLowerCase())) {
      return new Response(null, { status: 403 })
    }
    return net.fetch(pathToFileURL(path).href).catch(() => new Response(null, { status: 404 }))
  })
}
