import { HealthCheckResponse } from '@novara/shared';

export class HealthService {
  private readonly startTime: number;

  constructor() {
    this.startTime = Date.now();
  }

  public getOperationalStatus(): HealthCheckResponse {
    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000);

    return {
      status: 'ok',
      service: 'novara-api',
      version: '0.1.0-alpha.1',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      uptimeSeconds,
    };
  }
}
