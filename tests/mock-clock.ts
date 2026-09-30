// Loaded only by the isolated account integration test; application code never imports this file.
import {readFileSync} from 'node:fs';
const clock = Date.now;
Date.now = () => clock() + Number(readFileSync(process.env.TEST_CLOCK!, 'utf8'));
