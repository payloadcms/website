import { unauthorizedResponse } from '@root/utilities/endpointAuth'
import { isAdminOrCronRequest } from '@root/utilities/routeHandlerAuth'
import { NextResponse } from 'next/server'

import syncToAlgolia from '../../../../scripts/syncToAlgolia'

export async function GET(request: Request): Promise<Response> {
  if (!(await isAdminOrCronRequest(request.headers))) {
    return unauthorizedResponse()
  }

  await syncToAlgolia()

  return NextResponse.json((JSON.stringify({ success: true }), { status: 200 }))
}
