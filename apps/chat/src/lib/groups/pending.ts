import type { Statement } from '@freedi/shared-types';

/** My message as it shows until the server's copy arrives. `like` is any message or group beside it. */
export function pendingMessage(like: Statement, body: string, uid: string, quoted: Statement | null): Statement {
	const now = Date.now();

	return {
		...like,
		statementId: `pending-${now}`,
		statement: body,
		creatorId: uid,
		reactions: undefined,
		descendantMessageCount: undefined,
		createdAt: now,
		lastUpdate: now,
		replyTo: quoted
			? {
					statementId: quoted.statementId,
					statement: quoted.statement,
					creatorDisplayName: quoted.creator?.displayName ?? '',
				}
			: undefined,
	} as Statement;
}
