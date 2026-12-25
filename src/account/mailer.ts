import { Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { AppConfig } from '../config/config.js';
import { ParameterService } from './parameter.service.js';

const TIMEOUT = 10_000;

/** Sends through SMTP_URL; without it nothing can be sent. */
@Injectable()
export class Mailer {
  private readonly logger = new Logger('Mail');

  constructor(
    private readonly config: AppConfig,
    private readonly parameters: ParameterService,
  ) {}

  sender(): string | null {
    return this.config.mailFrom ?? this.parameters.getStrParam('EMAIL_FROM');
  }

  async send(to: string, subject: string, text: string): Promise<boolean> {
    const { smtpUrl } = this.config;
    const from = this.sender();
    if (smtpUrl === null || from === null) {
      this.logger.warn('No mail sent: SMTP_URL or the sender address is not set');
      return false;
    }
    try {
      const transport = createTransport({ url: smtpUrl, connectionTimeout: TIMEOUT, socketTimeout: TIMEOUT });
      await transport.sendMail({ from, to, subject, text });
      return true;
    } catch (error) {
      // The message can quote the address; the code cannot.
      this.logger.error(`A mail was not sent: ${(error as { code?: string }).code ?? 'unknown error'}`);
      return false;
    }
  }
}
