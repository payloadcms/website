import type { Access, FieldAccess, PayloadRequest } from 'payload'

export const isAdminUser = (user: PayloadRequest['user']): boolean =>
  user?.collection === 'users' && Boolean(user.roles?.includes('admin'))

export const isAdmin: Access = ({ req: { user } }) => {
  // Return true or false based on if the user has an admin role
  return Boolean(user?.roles?.includes('admin'))
}

export const isAdminFieldLevel: FieldAccess = ({ req: { user } }) => {
  // Return true or false based on if the user has an admin role
  return Boolean(user?.roles?.includes('admin'))
}
