import type { Request, Response } from 'express';
import { HealthService } from './health.service.ts';
import { ApiResponse, HealthCheckResponse } from '@novara/shared';

export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  public getHealth = (_req: Request, res: Response): void => {
    const health = this.healthService.getOperationalStatus();
    const responsePayload: ApiResponse<HealthCheckResponse> = {
      success: true,
      data: health,
      meta: {
        timestamp: new Date().toISOString(),
      },
    };

    res.status(200).json(responsePayload);
  };
}
