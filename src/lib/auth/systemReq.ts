import type { PayloadRequest } from 'payload'
import { createLocalReq } from 'payload'

/**
 * A request without a user that shares the caller's transaction. Server code uses it to write on a
 * frontend user's behalf after authorizing them explicitly; user-less Local API writes
 * are trusted server code.
 */
export const systemReq = async (req: PayloadRequest): Promise<PayloadRequest> => {
  const local = await createLocalReq({ context: req.context }, req.payload)
  local.transactionID = req.transactionID
  local.headers = req.headers
  local.i18n = req.i18n
  local.t = req.t
  return local
}
