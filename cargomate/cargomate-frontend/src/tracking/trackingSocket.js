import { io } from 'socket.io-client';
import { API_ORIGIN, SOCKET_IO_PATH } from '../shared/config/runtime';

const SOCKET_BASE_URL = (
  import.meta.env.VITE_SOCKET_BASE_URL
  || API_ORIGIN
).replace(/\/$/, '');

export const createTrackingSocket = ({
  tripId,
  token,
  role = 'watcher',
}) => io(SOCKET_BASE_URL, {
  path: SOCKET_IO_PATH,
  transports: ['websocket', 'polling'],
  upgrade: true,
  timeout: 10000,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 8000,
  auth: {
    tripId,
    token,
    role,
  },
});

export default createTrackingSocket;
