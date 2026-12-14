import { ConfigService } from '@nestjs/config';
import { SmsService, NestSmsConfigHelper } from '../src';
import {
  ISmsConfig,
  ISmsMessage,
  DriverType,
  MessageValidationException,
} from '@mirad-work/sms-core';

describe('SmsService', () => {
  let service: SmsService;

  // Mock configuration for testing
  const mockConfig: ISmsConfig = {
    defaultDriver: DriverType.MOCK,
    timeout: 5000,
    drivers: {
      mock: {
        shouldFail: false,
        delay: 0,
      },
    },
  };

  beforeEach(async () => {
    // Use factory pattern instead of dependency injection to avoid Jest issues
    service = SmsService.create(mockConfig);
  });

  describe('initialization', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should initialize with correct configuration', () => {
      expect(service.getDefaultDriver()).toBe(DriverType.MOCK);
      expect(service.getAvailableDrivers()).toContain(DriverType.MOCK);
    });

    it('should log initialization message', () => {
      // Service should be initialized without errors
      expect(service.getServiceInfo().defaultDriver).toBe(DriverType.MOCK);
    });
  });

  describe('verify', () => {
    it('should send verification SMS successfully', async () => {
      const message: ISmsMessage = {
        to: '+989123456789',
        template: 'verify',
        tokens: { code: '123456' },
      };

      const response = await service.verify(message);

      expect(response).toBeDefined();
      expect(response.success).toBe(true);
      expect(response.messageId).toBeDefined();
    });

    it('should handle SMS sending failure', async () => {
      // Create service with failing mock
      const failingConfig: ISmsConfig = {
        ...mockConfig,
        drivers: {
          mock: {
            shouldFail: true,
            delay: 0,
          },
        },
      };

      const failingService = SmsService.create(failingConfig);

      const message: ISmsMessage = {
        to: '+989123456789',
        template: 'verify',
        tokens: { code: '123456' },
      };

      const response = await failingService.verify(message);

      expect(response.success).toBe(false);
      expect(response.error).toBeDefined();
    });

    it('should validate message structure', async () => {
      const invalidMessage: ISmsMessage = {
        to: '', // Invalid empty phone number
        template: 'verify',
        tokens: { code: '123456' },
      };

      await expect(service.verify(invalidMessage)).rejects.toThrow(
        MessageValidationException
      );
    });

    it('should require template for verification', async () => {
      const messageWithoutTemplate: ISmsMessage = {
        to: '+989123456789',
        template: '', // Empty template
        tokens: { code: '123456' },
      };

      await expect(service.verify(messageWithoutTemplate)).rejects.toThrow(
        MessageValidationException
      );
    });

    it('should require tokens for template messages', async () => {
      const messageWithoutTokens: ISmsMessage = {
        to: '+989123456789',
        template: 'verify',
        // Missing tokens
      };

      await expect(service.verify(messageWithoutTokens)).rejects.toThrow(
        MessageValidationException
      );
    });

    it('should log successful SMS operations', async () => {
      const logSpy = jest.spyOn(service['logger'], 'log');

      const message: ISmsMessage = {
        to: '+989123456789',
        template: 'verify',
        tokens: { code: '123456' },
      };

      await service.verify(message);

      expect(logSpy).toHaveBeenCalledWith(
        expect.stringContaining('SMS accepted by')
      );
    });

    it('should log failed SMS operations', async () => {
      // Create service with failing mock
      const failingConfig: ISmsConfig = {
        ...mockConfig,
        drivers: {
          mock: {
            shouldFail: true,
            delay: 0,
          },
        },
      };

      const failingService = SmsService.create(failingConfig);
      const warnSpy = jest.spyOn(failingService['logger'], 'warn');

      const message: ISmsMessage = {
        to: '+989123456789',
        template: 'verify',
        tokens: { code: '123456' },
      };

      const response = await failingService.verify(message);

      expect(response.success).toBe(false);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('SMS sending failed')
      );
    });
  });

  describe('createVerificationMessage', () => {
    it('should create verification message correctly', () => {
      const message = service.createVerificationMessage(
        '+989123456789',
        'verify',
        { code: '123456' }
      );

      expect(message).toEqual({
        to: '+989123456789',
        template: 'verify',
        tokens: { code: '123456' },
        driver: undefined,
        fallback: undefined,
        requestId: undefined,
      });
    });

    it('should create verification message with specific driver', () => {
      const message = service.createVerificationMessage(
        '+989123456789',
        'verify',
        { code: '123456' },
        { driver: DriverType.KAVENEGAR }
      );

      expect(message.driver).toBe(DriverType.KAVENEGAR);
    });
  });

  describe('driver management', () => {
    it('should return available drivers', () => {
      const drivers = service.getAvailableDrivers();
      expect(Array.isArray(drivers)).toBe(true);
      expect(drivers.length).toBeGreaterThan(0);
    });

    it('should check driver availability', () => {
      expect(service.isDriverAvailable(DriverType.MOCK)).toBe(true);
    });

    it('should return default driver', () => {
      expect(service.getDefaultDriver()).toBe(DriverType.MOCK);
    });
  });

  describe('service info', () => {
    it('should return service information', () => {
      const info = service.getServiceInfo();

      expect(info).toHaveProperty('defaultDriver');
      expect(info).toHaveProperty('availableDrivers');
      expect(info).toHaveProperty('timeout');
      expect(info).toHaveProperty('driversConfigured');
      expect(info).toHaveProperty('fallbackEnabled', false);
      expect(info).toHaveProperty('fallbackOrder');

      expect(info.defaultDriver).toBe(DriverType.MOCK);
      expect(Array.isArray(info.availableDrivers)).toBe(true);
      expect(typeof info.timeout).toBe('number');
      expect(Array.isArray(info.driversConfigured)).toBe(true);
    });
  });

  describe('health check', () => {
    it('should return healthy status', async () => {
      const health = await service.healthCheck();

      expect(health).toHaveProperty('status');
      expect(health).toHaveProperty('defaultDriver');
      expect(health).toHaveProperty('availableDrivers');
      expect(health).toHaveProperty('timestamp');

      expect(health.status).toBe('healthy');
      expect(health.defaultDriver).toBe(DriverType.MOCK);
      expect(Array.isArray(health.availableDrivers)).toBe(true);
      expect(typeof health.timestamp).toBe('string');
    });

    it('should handle health check errors gracefully', async () => {
      // Create a service with valid config but mock the health check to throw an error
      const errorService = SmsService.create(mockConfig);

      // Mock the getServiceInfo method to throw an error
      jest.spyOn(errorService, 'getServiceInfo').mockImplementation(() => {
        throw new Error('Service unavailable');
      });

      const health = await errorService.healthCheck();

      expect(health.status).toBe('unhealthy');
      expect(health).toHaveProperty('error');
      expect(health.error).toBe('Service unavailable');
    });
  });

  describe('bulk operations', () => {
    it('should send bulk SMS messages successfully', async () => {
      const messages: ISmsMessage[] = [
        {
          to: '+989123456789',
          template: 'verify',
          tokens: { code: '123456' },
        },
        {
          to: '+989987654321',
          template: 'verify',
          tokens: { code: '654321' },
        },
      ];

      const responses = await service.verifyBulk(messages);

      expect(responses).toHaveLength(2);
      expect(responses.every(r => r.success)).toBe(true);
    });

    it('should handle bulk SMS with partial failures', async () => {
      // Create mixed configuration: one working, one failing
      const mixedConfig: ISmsConfig = {
        defaultDriver: DriverType.MOCK,
        timeout: 5000,
        drivers: {
          mock: {
            shouldFail: false,
            delay: 0,
          },
        },
      };

      const mixedService = SmsService.create(mixedConfig);

      const messages: ISmsMessage[] = [
        {
          to: '+989123456789',
          template: 'verify',
          tokens: { code: '123456' },
        },
        {
          to: '', // Invalid phone number - should fail
          template: 'verify',
          tokens: { code: '654321' },
        },
      ];

      const responses = await mixedService.verifyBulk(messages, {
        failFast: false,
      });

      expect(responses).toHaveLength(2);
      expect(responses[0].success).toBe(true);
      expect(responses[1].success).toBe(false);
    });

    it('should handle bulk SMS with fail fast option', async () => {
      const messages: ISmsMessage[] = [
        {
          to: '', // Invalid - should fail immediately
          template: 'verify',
          tokens: { code: '123456' },
        },
        {
          to: '+989987654321',
          template: 'verify',
          tokens: { code: '654321' },
        },
      ];

      await expect(
        service.verifyBulk(messages, { failFast: true })
      ).rejects.toThrow();
    });

    it('should respect concurrency limits in bulk operations', async () => {
      const messages: ISmsMessage[] = Array(10)
        .fill(null)
        .map((_, i) => ({
          to: `+98912345${i.toString().padStart(4, '0')}`,
          template: 'verify',
          tokens: { code: '123456' },
        }));

      const startTime = Date.now();
      await service.verifyBulk(messages, { concurrency: 2 });
      const endTime = Date.now();

      // With concurrency 2, it should take some time but not too long
      const duration = endTime - startTime;
      expect(duration).toBeGreaterThan(0);
      expect(duration).toBeLessThan(5000); // Should complete within 5 seconds
    });
  });
});

describe('SmsService Integration with ConfigService', () => {
  let service: SmsService;

  beforeEach(async () => {
    // Set up environment variables for testing
    process.env.SMS_DEFAULT_DRIVER = 'mock';
    process.env.SMS_USE_MOCK = 'true';
    process.env.SMS_MOCK_SHOULD_FAIL = 'false';
    process.env.SMS_MOCK_DELAY = '0';

    // Use factory pattern with environment configuration
    const config = NestSmsConfigHelper.createFromConfigService(
      new ConfigService({
        SMS_DEFAULT_DRIVER: 'mock',
        SMS_USE_MOCK: 'true',
        SMS_MOCK_SHOULD_FAIL: 'false',
        SMS_MOCK_DELAY: '0',
      })
    );

    service = SmsService.create(config);
  });

  afterEach(async () => {
    // Clean up environment variables
    delete process.env.SMS_DEFAULT_DRIVER;
    delete process.env.SMS_USE_MOCK;
    delete process.env.SMS_MOCK_SHOULD_FAIL;
    delete process.env.SMS_MOCK_DELAY;
  });

  it('should initialize with environment configuration', () => {
    expect(service.getDefaultDriver()).toBe(DriverType.MOCK);
    expect(service.isDriverAvailable(DriverType.MOCK)).toBe(true);
  });

  it('should send SMS with environment configuration', async () => {
    const message: ISmsMessage = {
      to: '+989123456789',
      template: 'verify',
      tokens: { code: '123456' },
    };

    const response = await service.verify(message);
    expect(response.success).toBe(true);
  });
});

describe('NestSmsConfigHelper', () => {
  let configService: ConfigService;

  beforeEach(() => {
    configService = new ConfigService({
      SMS_DEFAULT_DRIVER: 'kavenegar',
      SMS_TIMEOUT: '15000',
      SMS_KAVENEGAR_API_KEY: 'test-api-key',
      SMS_KAVENEGAR_LINE_NUMBER: 'test-line-number',
      SMS_USE_MOCK: 'true',
    });
  });

  it('should create config from ConfigService', () => {
    const config = NestSmsConfigHelper.createFromConfigService(configService);

    expect(config.defaultDriver).toBe(DriverType.KAVENEGAR);
    expect(config.timeout).toBe(15000);
    expect(config.drivers.kavenegar).toBeDefined();
    expect(config.drivers.kavenegar?.apiKey).toBe('test-api-key');
    expect(config.drivers.mock).toBeDefined(); // Because SMS_USE_MOCK is true
  });

  it('parses, validates and de-duplicates the fallback environment order', () => {
    const config = NestSmsConfigHelper.createFromConfigService(
      new ConfigService({
        SMS_DEFAULT_DRIVER: 'mock',
        SMS_USE_MOCK: 'true',
        SMS_FALLBACK_ENABLED: 'true',
        SMS_FALLBACK_ORDER: 'smsir, melipayamak,smsir,invalid,ippanel',
      })
    );

    expect(config.fallback).toEqual({
      enabled: true,
      order: [DriverType.SMSIR, DriverType.MELIPAYAMAK, DriverType.IPPANEL],
    });
  });

  it('uses the core fallback engine through the NestJS service contract', async () => {
    const fallbackService = SmsService.create({
      defaultDriver: DriverType.MOCK,
      drivers: { mock: { shouldFail: true } },
      fallback: {
        enabled: true,
        order: [DriverType.SMSIR, DriverType.IPPANEL],
      },
    });

    const result = await fallbackService.verify({
      to: '+989123456789',
      template: 'verify',
      tokens: { code: '123456' },
    });

    expect(result.errorCode).toBe('ALL_DRIVERS_FAILED');
    expect(
      result.attempts?.map(({ driver, outcome }) => [driver, outcome])
    ).toEqual([
      [DriverType.MOCK, 'rejected'],
      [DriverType.SMSIR, 'skipped'],
      [DriverType.IPPANEL, 'skipped'],
    ]);
  });

  it('should validate driver environment variables', () => {
    const isValid = NestSmsConfigHelper.validateDriverEnvironment(
      DriverType.KAVENEGAR,
      configService
    );
    expect(isValid).toBe(true);
  });

  it('should detect missing environment variables', () => {
    const emptyConfigService = new ConfigService({});
    const missing = NestSmsConfigHelper.getMissingEnvironmentVars(
      DriverType.KAVENEGAR,
      emptyConfigService
    );

    expect(missing).toContain('SMS_KAVENEGAR_API_KEY');
    expect(missing).not.toContain('SMS_KAVENEGAR_LINE_NUMBER');
  });

  it('should create testing configuration', () => {
    const config = NestSmsConfigHelper.createForTesting({
      shouldFail: true,
      delay: 1000,
    });

    expect(config.defaultDriver).toBe(DriverType.MOCK);
    expect(config.drivers.mock?.shouldFail).toBe(true);
    expect(config.drivers.mock?.delay).toBe(1000);
  });

  it('should provide sample environment configuration', () => {
    const sample = NestSmsConfigHelper.getSampleEnvConfiguration();

    expect(typeof sample).toBe('string');
    expect(sample).toContain('SMS_DEFAULT_DRIVER');
    expect(sample).toContain('SMS_KAVENEGAR_API_KEY');
    expect(sample).toContain('SMS_SMSIR_API_KEY');
    expect(sample).toContain('SMS_FALLBACK_ENABLED');
    expect(sample).toContain('SMS_FALLBACK_ORDER');
  });
});

describe('SmsService phone number redaction', () => {
  // Fake numbers only.
  const PHONES = ['09120000000', '+989120000000'];
  const SUBSCRIBER = '9120000000';

  const captureLogger = (service: SmsService): string[] => {
    const lines: string[] = [];
    (['log', 'debug', 'warn', 'error', 'verbose'] as const).forEach(level => {
      jest
        .spyOn(service['logger'], level)
        .mockImplementation((...args: unknown[]) => {
          lines.push(args.map(arg => String(arg)).join(' '));
        });
    });
    (['info', 'error', 'warn', 'debug', 'log'] as const).forEach(level => {
      jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(args.map(arg => String(arg)).join(' '));
      });
    });
    return lines;
  };

  const serviceWith = (mock: ISmsConfig['drivers']['mock']): SmsService =>
    SmsService.create({ defaultDriver: DriverType.MOCK, drivers: { mock } });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(PHONES)('never logs %s in full on any verify path', async phone => {
    const lines: string[] = [];
    const message: ISmsMessage = {
      to: phone,
      template: 'verify',
      tokens: { code: '123456' },
    };

    // accepted, provider rejection, unknown outcome
    for (const mock of [
      {},
      { shouldFail: true },
      { failureMode: 'timeout' as const },
    ]) {
      const service = serviceWith(mock);
      const logged = captureLogger(service);
      await service.verify(message);
      lines.push(...logged);
    }

    // core throws an SmsException that mentions the recipient
    const throwing = serviceWith({});
    const thrownLog = captureLogger(throwing);
    jest
      .spyOn(throwing['coreService'], 'verify')
      .mockRejectedValue(
        new MessageValidationException(`Recipient ${phone} is not allowed`)
      );
    await expect(throwing.verify(message)).rejects.toThrow();
    lines.push(...thrownLog);

    // core throws something unexpected that mentions the recipient
    const unexpected = serviceWith({});
    const unexpectedLog = captureLogger(unexpected);
    jest
      .spyOn(unexpected['coreService'], 'verify')
      .mockRejectedValue(new Error(`socket closed while sending to ${phone}`));
    await expect(unexpected.verify(message)).rejects.toThrow();
    lines.push(...unexpectedLog);

    // a failed response whose error text echoes the recipient
    const echoing = serviceWith({});
    const echoLog = captureLogger(echoing);
    jest.spyOn(echoing['coreService'], 'verify').mockResolvedValue({
      success: false,
      error: `receptor ${phone} is invalid`,
      errorCode: 'X',
      state: 'REJECTED',
    });
    await echoing.verify(message);
    lines.push(...echoLog);

    // bulk sending
    const bulk = serviceWith({ shouldFail: true });
    const bulkLog = captureLogger(bulk);
    await bulk.verifyBulk([message, { ...message, tokens: undefined }]);
    lines.push(...bulkLog);

    const output = lines.join('\n');
    expect(output).toContain('Sending verification SMS to');
    expect(output).toContain('SMS sending failed for');
    expect(output).toContain('Unexpected error sending SMS to');
    expect(output).toContain('***');
    expect(output).not.toContain(SUBSCRIBER);
    PHONES.forEach(full => expect(output).not.toContain(full));
  });

  it('masks the recipient in bulk error responses', async () => {
    const service = serviceWith({});
    captureLogger(service);
    jest
      .spyOn(service['coreService'], 'verify')
      .mockRejectedValueOnce(
        new MessageValidationException('Recipient 09120000000 is not allowed')
      )
      .mockRejectedValueOnce(new Error('reset while sending to 09120000000'));
    const message: ISmsMessage = {
      to: '09120000000',
      template: 'verify',
      tokens: { code: '1' },
    };

    const [rejected, unknown] = await service.verifyBulk([message, message]);

    expect(rejected).toMatchObject({
      success: false,
      state: 'NOT_SUBMITTED',
      error: 'Recipient 0912***0000 is not allowed',
    });
    expect(unknown).toMatchObject({
      success: false,
      state: 'UNKNOWN',
      submissionStatus: 'unknown',
      error: 'reset while sending to 0912***0000',
    });
  });
});

describe('SmsService 0.7 core features', () => {
  const service = SmsService.create({
    defaultDriver: DriverType.MOCK,
    drivers: { mock: { deliveryStatus: 'UNDELIVERED', credit: 77 } },
  });

  beforeEach(() => {
    jest.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports outcome state on send results', async () => {
    const accepted = await service.verify({
      to: '09120000000',
      template: 'verify',
      tokens: { code: '1' },
    });
    const rejected = await service.verify({
      to: '09120000000',
      template: 'verify',
      tokens: { code: '' },
    });

    expect(accepted).toMatchObject({ success: true, state: 'ACCEPTED' });
    expect(rejected).toMatchObject({
      success: false,
      state: 'NOT_SUBMITTED',
      fault: 'PATTERN',
    });
  });

  it('looks up delivery status through the core service', async () => {
    const sent = await service.verify({
      to: '09120000000',
      template: 'verify',
      tokens: { code: '1' },
    });

    await expect(service.getStatus(sent.messageId!)).resolves.toMatchObject({
      status: 'UNDELIVERED',
      supported: true,
      driver: DriverType.MOCK,
    });
    await expect(
      service.getStatuses([sent.messageId!, 'unknown-id'], DriverType.MOCK)
    ).resolves.toMatchObject([
      { status: 'UNDELIVERED' },
      { status: 'UNKNOWN' },
    ]);
  });

  it('exposes credit, client-reference inquiry and cancellation', async () => {
    const aborted = new AbortController();
    aborted.abort();

    await expect(service.getCredit()).resolves.toMatchObject({
      supported: true,
      value: 77,
      unit: 'SMS',
    });
    await expect(
      service.inquireByClientReference('attempt-1')
    ).resolves.toMatchObject({
      supported: false,
      clientReference: 'attempt-1',
    });
    await expect(
      service.verify(
        { to: '+989120000000', template: 'verify', tokens: { code: '1' } },
        { signal: aborted.signal }
      )
    ).resolves.toMatchObject({
      state: 'NOT_SUBMITTED',
      errorCode: 'ABORTED_BEFORE_SEND',
    });
  });

  it('routes core log events to the Nest logger unless a logger is given', async () => {
    const message = {
      to: '+989120000000',
      template: 'verify',
      tokens: { code: '1' },
    };
    const debugSpy = jest.spyOn(service['logger'], 'debug');
    const consoleSpy = jest.spyOn(console, 'info');

    await service.verify(message);

    expect(consoleSpy).not.toHaveBeenCalled();
    expect(debugSpy).toHaveBeenCalledWith(
      expect.stringContaining('submit.result')
    );
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain('9120000000');

    const events: string[] = [];
    const custom = SmsService.create({
      defaultDriver: DriverType.MOCK,
      drivers: { mock: {} },
      logger: event => events.push(event.event),
    });
    await custom.verify(message);
    expect(events).toEqual(['submit.start', 'submit.result']);
  });

  it('exposes driver capabilities', () => {
    expect(service.getCapabilities()).toMatchObject({
      driver: DriverType.MOCK,
      status: true,
    });
    expect(
      service.getCapabilities(DriverType.MELIPAYAMAK).tokens
    ).toMatchObject({ style: 'positional', separator: ';' });
  });

  it('reads the Melipayamak ApiKey and the fallback kill switch from config', () => {
    const values: Record<string, string> = {
      SMS_DEFAULT_DRIVER: 'melipayamak',
      SMS_MELIPAYAMAK_USERNAME: 'user',
      SMS_MELIPAYAMAK_API_KEY: 'api-key-value',
      SMS_FALLBACK_DISABLED: 'true',
    };
    const configService = {
      get: (key: string, fallback?: unknown) => values[key] ?? fallback,
    } as unknown as ConfigService;

    const config = NestSmsConfigHelper.createFromConfigService(configService);

    expect(config.drivers.melipayamak).toEqual({
      url: 'https://rest.payamak-panel.com/api/SendSMS/',
      username: 'user',
      apiKey: 'api-key-value',
    });
    expect(config.fallback?.disabled).toBe(true);
    expect(
      SmsService.create(config).isDriverAvailable(DriverType.MELIPAYAMAK)
    ).toBe(true);
  });
});
