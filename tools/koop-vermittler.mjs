import { PeerServer } from 'peer'; PeerServer({ host: '127.0.0.1', port: 9123, path: '/' }, () => console.log('up'));
