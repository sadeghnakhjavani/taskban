import { APIError, type CollectionBeforeChangeHook } from 'payload'

/**
 * - The very first user created by an admin (or seed) becomes the organization owner.
 * - While an owner exists, nobody may become owner (or the owner be demoted)
 *   except through the transfer-ownership endpoint (`req.context.ownershipTransfer`).
 */
export const firstUserIsOwner: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  // Self-registered people are free-plan guests, never the owner (even on an empty install).
  if (operation === 'create' && req.context?.selfRegistration) {
    data.orgRole = 'guest'
    return data
  }

  if (operation === 'create') {
    // Self-registered guests don't count: the first staff account still becomes owner.
    const { totalDocs } = await req.payload.count({
      collection: 'users',
      overrideAccess: true,
      req,
      where: { orgRole: { not_equals: 'guest' } },
    })
    if (totalDocs === 0) {
      data.orgRole = 'owner'
      return data
    }
  }

  if (req.context?.ownershipTransfer) return data

  const wasOwner = originalDoc?.orgRole === 'owner'
  const willBeOwner = (data.orgRole ?? originalDoc?.orgRole) === 'owner'

  if (wasOwner && !willBeOwner) {
    throw new APIError('Owner role can only be changed via ownership transfer.', 403)
  }
  if (!wasOwner && willBeOwner) {
    throw new APIError('Owner role can only be assigned via ownership transfer.', 403)
  }
  return data
}
