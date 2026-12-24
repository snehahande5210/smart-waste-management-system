import type { Router } from 'express';

declare global {
  namespace Express {
    interface Locals {
      requestId?: string;
    }
  }
}

export interface ModuleRouteDefinition {
  readonly basePath: string;
  readonly router: Router;
}
