declare global {
  namespace Express {
    interface Request {
      userId?: string;
      /** Present only inside a DuoSync view session (the partner is viewing this account — chats are view-only). */
      duosync?: { ownerId: string; viewerId: string; linkId: string };
    }
  }
}
export {};
