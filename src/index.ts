import type { IncomingMessage } from 'node:http';
import type { Request as ExpressRequest } from 'express';
import * as https from 'https';

const AGENT_MONITOR_SDK_VERSION = '0.2.4';

export type Headers = Record<string, string | Array<string> | undefined>;

export type Request = IncomingMessage | ExpressRequest;

export interface AgentMonitorRequest {
	path: string
	method: string
	headers: Headers
	query?: string
	httpVersion?: string
	requestTime?: Date | string
}

export interface AgentMonitorConfig {
	endpoint: string
}

export class AgentMonitor {
	private readonly token: string;
	private readonly config: AgentMonitorConfig;

	constructor(token: string)
	constructor(token: string, config: AgentMonitorConfig)
	constructor(token: string, config?: AgentMonitorConfig) {
		if (!token) throw new Error('Agent Monitor requires a token to function!');

		const defaultConfig = {
			endpoint: "https://api.agentmonitor.io/v1/track",
		};

		this.token = token;
		this.config = { ...defaultConfig, ...config };
	}

	track(request: Request): void
	async track(req: Request): Promise<void> {
		if (!this.config.endpoint) return;

		const normalized: AgentMonitorRequest = this.normalize(req);

		const payload = JSON.stringify({
			path: normalized.path,
			method: normalized.method,
			headers: this.filter(normalized.headers),
			query: normalized.query,
			http_version: normalized.httpVersion,
			request_time: normalized.requestTime,
			source: 'nodesdk/' + AGENT_MONITOR_SDK_VERSION,
		})

		const endpointUrl = new URL(this.config.endpoint);

		const options = {
			hostname: endpointUrl.hostname,
			path: endpointUrl.pathname,
			method: 'POST',
			headers: {
				"Authorization": "Bearer " + this.token,
				"Content-Type": "application/json",
				"Content-Length": Buffer.byteLength(payload)
			}
		}

		const request = https.request(options);

		request.on('error', (e) => {
			console.error('Agent Monitor failed to ingest visit: ' + e.message);
		});

		request.write(payload);
		request.end();
	}
	
	private normalize(req: Request): AgentMonitorRequest {
		const url = new URL('originalUrl' in req ? req.originalUrl : req.url || '/', 'https://agentmonitor.io/');

		return {
			path: url.pathname,
			method: req.method || 'GET',
			headers: req.headers,
			query: url.search || undefined,
			httpVersion: req.httpVersion || undefined,
			requestTime: req.headers['date'] || new Date(),
		}
	}
	
	private filter(headers: Headers): Headers {
		const excluded = new Set([
			"authorization",
			"proxy-authorization",
			"cookie",
			"set-cookie"
		])

		const result: Headers = {};
		for (const key in headers) {
			if (!Object.prototype.hasOwnProperty.call(headers, key)) continue;
			if (excluded.has(key.toLowerCase())) continue;

			const value = headers[key];
			result[key] = Array.isArray(value) ? value.join(", ") : value;
		}

		return result;
	}
}