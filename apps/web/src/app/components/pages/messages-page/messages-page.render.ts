import type { Identity } from '@shared/crypto/secure-messaging';
import type { CodeIssue } from '@shared/messaging/code-format';
import type { contactBundle, MessagingEnvelope } from '@shared/types/messaging';
import type { DisplayMessage } from './messages-page.types';
import { decryptMessage } from '@shared/crypto/secure-messaging';
import { validateCodeBlock } from '@shared/messaging/code-format';
import { detectCodeLanguage, parseMessageContent } from '@shared/messaging/message-content';

export async function renderMessage(
	item: MessagingEnvelope,
	identity: Identity,
	peer: ReturnType<typeof contactBundle>,
	selfLogin: string,
): Promise<DisplayMessage> {
	const mine = item.sender === selfLogin;
	const senderBundle = mine ? identity.bundle : peer;
	const expectedRecipient = mine ? peer : identity.bundle;
	if (item.envelope.keyId && item.envelope.keyId !== senderBundle.keyId) {
		return lockedMessage(item, mine, 'Ключ отправителя изменился. Для этой старой переписки нужен прежний ключ.');
	}
	if (
		item.envelope.recipientKeyId &&
		expectedRecipient &&
		item.envelope.recipientKeyId !== expectedRecipient.keyId
	) {
		return lockedMessage(item, mine, 'Ключ получателя изменился. Восстановите прежний ключ из резервной копии.');
	}
	try {
		const text = await decryptMessage(
			identity,
			mine ? identity.bundle : peer,
			item.envelope,
			mine ? peer : undefined,
		);
		const parsed = parseMessageContent(text);
		const codeIssues: CodeIssue[] = [];

		for (const span of parsed.spans) {
			if (span.kind !== 'codeblock') {
				continue;
			}
			const language = span.language || detectCodeLanguage(span.text) || '';
			const issue = await validateCodeBlock(span.text, language);

			if (issue) {
				codeIssues.push({ ...issue, message: `${language || 'code'}: ${issue.message}` });
			}
		}

		return {
			id: item.id,
			mine,
			text,
			spans: parsed.spans,
			media: parsed.media,
			createdAt: item.createdAt,
			encrypted: item.envelope.algorithm !== 'PLAINTEXT',
			error: '',
			editedAt: item.editedAt,
			readAt: item.readAt,
			reactions: item.reactions ?? [],
			codeIssues,
		};
	} catch {
		return lockedMessage(item, mine, 'Не удалось расшифровать сообщение');
	}
}

function lockedMessage(item: MessagingEnvelope, mine: boolean, error: string): DisplayMessage {
	return {
		id: item.id,
		mine,
		text: '',
		spans: [],
		media: [],
		createdAt: item.createdAt,
		encrypted: true,
		error,
		reactions: item.reactions ?? [],
		codeIssues: [],
	};
}
