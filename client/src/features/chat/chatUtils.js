export const MAX_MESSAGE_LENGTH = 2000;

export function appendUniqueMessage(existingMessages, incomingMessage) {
  if (!incomingMessage || incomingMessage.id == null) {
    return existingMessages;
  }

  if (existingMessages.some((msg) => msg.id === incomingMessage.id)) {
    return existingMessages;
  }

  return [...existingMessages, incomingMessage];
}

export function formatMessageTime(isoDate) {
  if (!isoDate) {
    return '';
  }

  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
