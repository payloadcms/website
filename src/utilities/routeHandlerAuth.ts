import configPromise from '@payload-config'
import { isAdminUser } from '@root/access/isAdmin'
import { getPayload } from 'payload'

import { hasValidCronSecret } from './endpointAuth'

/**
 * For Next.js route handlers, which do not get `req.user` from Payload.
 * Payload endpoints should check `isAdminUser(req.user)` directly instead,
 * because importing this file from a Payload endpoint creates a circular import
 * with the Payload config.
 */
export const isAdminRequest = async (headers: Headers): Promise<boolean> => {
  try {
    const payload = await getPayload({ config: configPromise })
    const { user } = await payload.auth({ headers })

    return isAdminUser(user)
  } catch {
    return false
  }
}

export const isAdminOrCronRequest = async (headers: Headers): Promise<boolean> =>
  hasValidCronSecret(headers) || (await isAdminRequest(headers))
