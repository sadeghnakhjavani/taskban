import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)
import { redirects } from './redirects'

const NEXT_PUBLIC_SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

const nextConfig: NextConfig = {
  // Temporarily required on Windows until Next.js fixes Turbopack Sass resolution.
  // See: https://github.com/vercel/next.js/issues/86431
  sassOptions: {
    loadPaths: ['./node_modules/@payloadcms/ui/dist/scss/'],
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
    qualities: [90, 100],
    remotePatterns: [
      ...[NEXT_PUBLIC_SERVER_URL /* 'https://example.com' */].map((item) => {
        const url = new URL(item)

        return {
          hostname: url.hostname,
          protocol: url.protocol.replace(':', '') as 'http' | 'https',
        }
      }),
    ],
  },
  // Docker image (see Dockerfile): a self-contained server.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const } : {}),
  reactStrictMode: true,
  // Whiteboard saves send the whole scene (up to `MAX_SCENE_BYTES`, 8 MB) or one image through a
  // server action; the default limit is 1 MB.
  experimental: { serverActions: { bodySizeLimit: '12mb' } },
  redirects,
  // OAuth discovery for MCP clients (RFC 9728, RFC 8414): served by `src/lib/mcp/endpoints.ts`.
  rewrites: async () => [
    { destination: '/api/oauth/protected-resource', source: '/.well-known/oauth-protected-resource/:path*' },
    { destination: '/api/oauth/protected-resource', source: '/.well-known/oauth-protected-resource' },
    { destination: '/api/oauth/metadata', source: '/.well-known/oauth-authorization-server/:path*' },
    { destination: '/api/oauth/metadata', source: '/.well-known/oauth-authorization-server' },
  ],
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig)
