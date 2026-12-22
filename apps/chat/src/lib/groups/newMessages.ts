/**
 * Tells a new message apart from every other change of a group's document. The
 * document carries its last message, so no messages have to be loaded for this.
 */
import type { SimpleStatement, Statement } from '@freedi/shared-types';

/** Returns the message that is new since the last look at its group, if somebody else wrote it. */
export function messageNews(myUid: string): (group: Statement) => SimpleStatement | null {
	/** When the newest message I know of was written, by group. */
	const known = new Map<string, number>();

	return (group) => {
		const last: SimpleStatement | undefined = group.lastSubStatements?.[0];
		const writtenAt = last?.createdAt ?? 0;
		const before = known.get(group.statementId);
		known.set(group.statementId, Math.max(before ?? 0, writtenAt));
		// The first look only shows what was there already.
		if (!last || before === undefined || writtenAt <= before) return null;

		return last.creatorId === myUid ? null : last;
	};
}
