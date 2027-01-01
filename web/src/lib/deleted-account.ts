/** What's left of a deleted account: see lib/delete-account.ts. `.invalid` addresses can never receive email. */
export const DELETED_NAME = "Deleted account";
const DOMAIN = "@deleted.invalid";

export const deletedEmail = (id: string) => `deleted-${id}${DOMAIN}`;
export const isDeletedEmail = (email: string) => email.endsWith(DOMAIN);

/** For lists and counts of people: leaves deleted accounts out. */
export const NOT_DELETED = { NOT: { email: { endsWith: DOMAIN } } };
