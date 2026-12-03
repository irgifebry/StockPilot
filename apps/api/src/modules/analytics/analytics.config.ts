import { ConfigService } from '@nestjs/config';
import { Injectable } from '@nestjs/common';

export interface MovementRules {
  fastMovingMinDaily: number;
  slowMovingMaxDaily: number;
  defaultLeadTimeDays: number;
  analysisWindowDays: number;
  description: string;
}

@Injectable()
export class AnalyticsConfig {
  constructor(private readonly config: ConfigService) {}

  rules(): MovementRules {
    const fastMovingMinDaily = Number(this.config.get('FAST_MOVING_MIN_DAILY') ?? 20);
    const slowMovingMaxDaily = Number(this.config.get('SLOW_MOVING_MAX_DAILY') ?? 1);
    const defaultLeadTimeDays = Number(this.config.get('DEFAULT_LEAD_TIME_DAYS') ?? 7);
    const analysisWindowDays = Number(this.config.get('ANALYSIS_WINDOW_DAYS') ?? 30);
    return {
      fastMovingMinDaily,
      slowMovingMaxDaily,
      defaultLeadTimeDays,
      analysisWindowDays,
      description:
        `Produk Fast Moving jika rata-rata outbound harian >= ${fastMovingMinDaily} unit. ` +
        `Slow Moving jika 0 < rata-rata outbound harian <= ${slowMovingMaxDaily} unit. ` +
        `Non Moving jika tidak ada outbound dalam periode analisis. ` +
        `Reorder Point = (rata-rata outbound harian x lead time) + safety stock. ` +
        ` lead time bawaan ${defaultLeadTimeDays} hari; jendela analisis ${analysisWindowDays} hari. ` +
        `Ini adalah rata-rata historis, bukan forecast AI.`,
    };
  }
}
