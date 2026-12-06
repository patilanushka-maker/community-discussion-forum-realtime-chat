import { io } from 'socket.io-client';
import { apiConfig } from './apiConfig';

export function createChatSocket() {
  return io(apiConfig.socketUrl, {
    withCredentials: true,
    autoConnect: true,
  });
}
