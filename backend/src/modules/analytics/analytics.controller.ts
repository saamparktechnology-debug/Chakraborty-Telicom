import { Request, Response, NextFunction } from 'express';
import { analyticsService } from './analytics.service';

export class AnalyticsController {
  async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const loadingDate = req.query.loadingDate as string | undefined;
      const data = await analyticsService.getOverview(loadingDate);
      res.status(200).json({ success: true, ...data });
    } catch (error) {
      next(error);
    }
  }

  async getTaxReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const from = req.query.from as string | undefined;
      const to = req.query.to as string | undefined;
      const billType = (req.query.billType as 'ALL' | 'GST' | 'NON_GST') || 'ALL';
      const channel = (req.query.channel as 'ALL' | 'B2B' | 'B2C') || 'ALL';
      const format = (req.query.format as 'json' | 'csv') || 'csv';

      const report = await analyticsService.getTaxReport({
        from,
        to,
        billType,
        channel,
      });

      if (format === 'json') {
        res.status(200).json({ success: true, ...report });
        return;
      }

      const csv = analyticsService.formatTaxReportCsv(report.rows);
      const fromLabel = report.filters.from || 'all';
      const toLabel = report.filters.to || 'all';
      const filename = `amul_tax_report_${report.filters.billType.toLowerCase()}_${fromLabel}_to_${toLabel}.csv`;

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  }

  async getProfitLoss(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const from = req.query.from as string | undefined;
      const to = req.query.to as string | undefined;
      const channel = (req.query.channel as 'ALL' | 'B2B' | 'B2C') || 'ALL';

      const report = await analyticsService.getProfitLossReport({
        from,
        to,
        channel,
      });
      res.status(200).json({ success: true, ...report });
    } catch (error) {
      next(error);
    }
  }
  async getChannelSales(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const from = req.query.from as string | undefined;
      const to = req.query.to as string | undefined;
      const report = await analyticsService.getChannelSales360({ from, to });
      res.status(200).json({ success: true, ...report });
    } catch (error) {
      next(error);
    }
  }
}

export const analyticsController = new AnalyticsController();
