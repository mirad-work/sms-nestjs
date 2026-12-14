import { Injectable, Inject, Logger } from '@nestjs/common';
import {
  SmsService as CoreSmsService,
  ISmsMessage,
  ISmsResponse,
  ISmsConfig,
  ISmsCallOptions,
  ISmsCreditResult,
  ISmsDriverCapabilities,
  ISmsInquiryResult,
  ISmsLogEvent,
  ISmsStatusResult,
  DriverType,
  SmsException,
  MessageValidationException,
  ConfigurationException,
  maskPhone,
  redactPhones,
} from '@mirad-work/sms-core';
import { SMS_CONFIG } from './interfaces/sms-module-options.interface';

/**
 * NestJS SMS Service wrapper
 * Provides SMS functionality as a NestJS injectable service
 *
 * This service wraps the core SMS service and integrates it with NestJS dependency injection,
 * logging, and error handling patterns.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly coreService: CoreSmsService;

  constructor(@Inject(SMS_CONFIG) private readonly config: ISmsConfig) {
    // Unless the application supplies its own logger, route sms-core's safe
    // log events (ids, codes, masked destination) to the Nest logger.
    this.coreService = new CoreSmsService(
      config.logger === undefined
        ? { ...config, logger: event => this.logCoreEvent(event) }
        : config
    );
    this.logger.log(
      'SMS Service initialized with default driver: ' + config.defaultDriver
    );
  }

  /**
   * Construct an SmsService directly from a config, bypassing the Nest
   * injector. Useful for unit tests or scripts that have no application
   * context; inside a Nest app, inject SmsService instead.
   */
  static create(config: ISmsConfig): SmsService {
    return new SmsService(config);
  }

  /**
   * Send a template-based SMS message (OTP, verification codes, etc.)
   *
   * @param message SMS message configuration
   * @returns Promise resolving to SMS response
   *
   * @example
   * ```typescript
   * const response = await smsService.verify({
   *   to: '+989123456789',
   *   template: 'otp-verification',
   *   tokens: { code: '123456', appName: 'MyApp' }
   * });
   * ```
   */
  async verify(
    message: ISmsMessage,
    options?: ISmsCallOptions
  ): Promise<ISmsResponse> {
    const startTime = Date.now();

    try {
      this.logger.debug(
        `Sending verification SMS to ${maskPhone(message.to)} using template ${message.template}`
      );

      const response = await this.coreService.verify(message, options);

      const duration = Date.now() - startTime;

      if (response.success) {
        this.logger.log(
          `SMS accepted by ${response.driver || message.driver || this.config.defaultDriver} in ${duration}ms (ID: ${response.messageId}, request: ${response.requestId})`
        );
      } else {
        this.logger.warn(
          `SMS sending failed for ${maskPhone(message.to)}: ${redactPhones(String(response.error))} (${response.errorCode}, ${response.state})`
        );
      }

      return response;
    } catch (error) {
      const duration = Date.now() - startTime;

      if (error instanceof SmsException) {
        this.logger.error(
          `SMS sending failed for ${maskPhone(message.to)} after ${duration}ms: ${redactPhones(error.message)}`,
          error.stack ? redactPhones(error.stack) : undefined
        );
      } else {
        this.logger.error(
          `Unexpected error sending SMS to ${maskPhone(message?.to)} after ${duration}ms`,
          redactPhones(
            error instanceof Error
              ? error.stack || error.message
              : String(error)
          )
        );
      }

      throw error;
    }
  }

  /** Write one of sms-core's safe log events through the Nest logger. */
  private logCoreEvent(event: ISmsLogEvent): void {
    const { level, event: name, ...fields } = event;
    const line = `${name} ${JSON.stringify(fields)}`;
    if (level === 'error') this.logger.error(line);
    else if (level === 'warn') this.logger.warn(line);
    else this.logger.debug(line);
  }

  /**
   * Create a verification message object with proper validation
   *
   * @param to Recipient phone number
   * @param template Template identifier
   * @param tokens Template variables/tokens
   * @param options Additional options
   * @returns Constructed SMS message object
   */
  createVerificationMessage(
    to: string,
    template: string,
    tokens: Record<string, unknown> | readonly unknown[],
    options: {
      driver?: DriverType;
      fallback?: boolean;
      requestId?: string;
    } = {}
  ): ISmsMessage {
    return this.coreService.createVerificationMessage(
      to,
      template,
      tokens,
      options
    );
  }

  /**
   * Look up the delivery status of an accepted message.
   *
   * Provider and transport failures are returned as `status: 'UNKNOWN'` with
   * `error`; a driver without status support returns `supported: false`.
   *
   * @param messageId Provider message id returned by `verify()`
   * @param driver Driver that accepted the message (default driver if omitted)
   */
  async getStatus(
    messageId: string,
    driver?: DriverType,
    options?: ISmsCallOptions
  ): Promise<ISmsStatusResult> {
    return this.coreService.getStatus(messageId, driver, options);
  }

  /**
   * Batch form of `getStatus`; results are in the order of `messageIds`.
   */
  async getStatuses(
    messageIds: readonly string[],
    driver?: DriverType,
    options?: ISmsCallOptions
  ): Promise<ISmsStatusResult[]> {
    return this.coreService.getStatuses(messageIds, driver, options);
  }

  /**
   * Remaining account credit on a driver. Never throws for provider failures;
   * a driver without a credit lookup returns `supported: false`.
   */
  async getCredit(
    driver?: DriverType,
    options?: ISmsCallOptions
  ): Promise<ISmsCreditResult> {
    return this.coreService.getCredit(driver, options);
  }

  /**
   * Ask the provider about a send by the caller's own reference. Returns
   * `supported: false` where the send operation has no reliable reference.
   */
  async inquireByClientReference(
    clientReference: string,
    driver?: DriverType,
    options?: ISmsCallOptions
  ): Promise<ISmsInquiryResult> {
    return this.coreService.inquireByClientReference(
      clientReference,
      driver,
      options
    );
  }

  /**
   * Capability flags (pattern, status, token rules...) for a driver.
   *
   * @param driver Driver type (default driver if omitted)
   */
  getCapabilities(driver?: DriverType): ISmsDriverCapabilities {
    return this.coreService.getCapabilities(driver);
  }

  /**
   * Get list of available SMS drivers
   *
   * @returns Array of available driver types
   */
  getAvailableDrivers(): DriverType[] {
    return this.coreService.getAvailableDrivers();
  }

  /**
   * Check if a specific driver is available and configured
   *
   * @param driverType Driver type to check
   * @returns True if driver is available
   */
  isDriverAvailable(driverType: DriverType): boolean {
    return this.coreService.isDriverAvailable(driverType);
  }

  /**
   * Get the default driver type configured for this service
   *
   * @returns Default driver type
   */
  getDefaultDriver(): DriverType {
    return this.coreService.getDefaultDriver();
  }

  /**
   * Get current service configuration (for debugging/monitoring)
   * Note: Sensitive information like API keys are excluded
   *
   * @returns Sanitized configuration information
   */
  getServiceInfo(): {
    defaultDriver: DriverType;
    availableDrivers: DriverType[];
    timeout: number;
    driversConfigured: string[];
    fallbackEnabled: boolean;
    fallbackOrder: DriverType[];
  } {
    return {
      defaultDriver: this.getDefaultDriver(),
      availableDrivers: this.getAvailableDrivers(),
      timeout: this.config.timeout || 10000,
      fallbackEnabled: this.config.fallback?.enabled === true,
      fallbackOrder: [...(this.config.fallback?.order || [])],
      driversConfigured: Object.keys(this.config.drivers).filter(
        key => this.config.drivers[key as DriverType]
      ),
    };
  }

  /**
   * Health check method for monitoring
   * Returns the service status and basic configuration info
   *
   * @returns Service health information
   */
  async healthCheck(): Promise<{
    status: 'healthy' | 'unhealthy';
    defaultDriver: DriverType;
    availableDrivers: DriverType[];
    timestamp: string;
    error?: string;
  }> {
    try {
      const serviceInfo = this.getServiceInfo();

      return {
        status: 'healthy',
        defaultDriver: serviceInfo.defaultDriver,
        availableDrivers: serviceInfo.availableDrivers,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error('SMS Service health check failed', error);

      return {
        status: 'unhealthy',
        defaultDriver: this.config.defaultDriver,
        availableDrivers: [],
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Send multiple verification messages concurrently
   * Useful for bulk operations with proper error handling
   *
   * @param messages Array of SMS messages to send
   * @param options Bulk sending options
   * @returns Array of responses corresponding to input messages
   */
  async verifyBulk(
    messages: ISmsMessage[],
    options: {
      concurrency?: number;
      failFast?: boolean;
    } = {}
  ): Promise<ISmsResponse[]> {
    const { concurrency = 5, failFast = false } = options;

    this.logger.debug(
      `Sending ${messages.length} SMS messages with concurrency ${concurrency}`
    );

    const results: ISmsResponse[] = [];

    // Process messages in batches
    for (let i = 0; i < messages.length; i += concurrency) {
      const batch = messages.slice(i, i + concurrency);

      const batchPromises = batch.map(async (message, index) => {
        try {
          const response = await this.verify(message);
          return { index: i + index, response };
        } catch (error) {
          // Validation and configuration errors are thrown before anything
          // is sent; any other thrown error leaves the outcome unknown.
          const definite =
            error instanceof MessageValidationException ||
            error instanceof ConfigurationException;
          const errorResponse: ISmsResponse = {
            success: false,
            error: redactPhones(
              error instanceof Error ? error.message : String(error)
            ),
            errorCode:
              error instanceof SmsException ? error._code : 'UNKNOWN_ERROR',
            state: definite ? 'NOT_SUBMITTED' : 'UNKNOWN',
            submissionStatus: definite ? 'rejected' : 'unknown',
            fallbackEligible: false,
          };

          if (failFast) {
            throw error;
          }

          return { index: i + index, response: errorResponse };
        }
      });

      try {
        const batchResults = await Promise.all(batchPromises);

        // Place results in correct order
        batchResults.forEach(({ index, response }) => {
          results[index] = response;
        });
      } catch (error) {
        if (failFast) {
          throw error;
        }
      }
    }

    const successCount = results.filter(r => r.success).length;
    this.logger.log(
      `Bulk SMS completed: ${successCount}/${messages.length} successful`
    );

    return results;
  }
}
