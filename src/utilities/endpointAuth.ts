import { timingSafeEqual } from 'crypto'

const secretsMatch = (providedSecret: string, expectedSecret: string): boolean => {
  const providedBuffer = Buffer.from(providedSecret)
  const expectedBuffer = Buffer.from(expectedSecret)

  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  )
}

/**
 * Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when the CRON_SECRET env var is set.
 * https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs
 */
export const hasValidCronSecret = (headers: Headers): boolean => {
  const cronSecret = process.env.CRON_SECRET

  if (!cronSecret) {
    return false
  }

  const authorizationHeader = headers.get('authorization') ?? ''

  return secretsMatch(authorizationHeader, `Bearer ${cronSecret}`)
}

export const unauthorizedResponse = (): Response =>
  Response.json({ message: 'Unauthorized', success: false }, { status: 401 })
