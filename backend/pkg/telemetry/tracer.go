// Package telemetry 提供 OpenTelemetry 分布式追踪功能
// 支持 Jaeger, Zipkin, Tempo 等追踪后端
package telemetry

import (
	"context"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/version"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/sdk/resource"
	"go.opentelemetry.io/otel/sdk/trace"
	semconv "go.opentelemetry.io/otel/semconv/v1.17.0"
)

// InitTracer 初始化 OpenTelemetry TracerProvider 与 W3C TraceContext 传播器。
func InitTracer(serviceName, otlpEndpoint string) (*trace.TracerProvider, error) {
	ctx := context.Background()

	// Always configure W3C traceparent/baggage propagation so inbound and
	// outbound spans preserve distributed trace context.
	otel.SetTextMapPropagator(propagation.NewCompositeTextMapPropagator(
		propagation.TraceContext{},
		propagation.Baggage{},
	))

	// 如果没有配置 OTLP 端点，返回 no-op provider
	if otlpEndpoint == "" {
		otlpEndpoint = os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT")
		if otlpEndpoint == "" {
			return trace.NewTracerProvider(), nil
		}
	}

	opts := []otlptracehttp.Option{
		otlptracehttp.WithEndpoint(otlpEndpoint),
	}
	if shouldUseInsecureOTLP() {
		opts = append(opts, otlptracehttp.WithInsecure())
	}

	exporter, err := otlptracehttp.New(ctx, opts...)
	if err != nil {
		return nil, err
	}

	res, err := resource.New(ctx,
		resource.WithAttributes(
			semconv.ServiceName(serviceName),
			semconv.ServiceVersion(version.Version),
		),
	)
	if err != nil {
		return nil, err
	}

	tp := trace.NewTracerProvider(
		trace.WithBatcher(exporter,
			trace.WithBatchTimeout(5*time.Second),
			trace.WithMaxExportBatchSize(512),
		),
		trace.WithResource(res),
		trace.WithSampler(resolveTracerSampler()),
	)

	otel.SetTracerProvider(tp)
	return tp, nil
}

func shouldUseInsecureOTLP() bool {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv("OTEL_EXPORTER_OTLP_INSECURE")))
	switch raw {
	case "true", "1", "yes":
		return true
	case "false", "0", "no":
		return false
	}
	return !strings.EqualFold(strings.TrimSpace(os.Getenv("PANTHEON_ENV")), "production")
}

func resolveTracerSampler() trace.Sampler {
	if raw := strings.TrimSpace(os.Getenv("OTEL_TRACES_SAMPLER_ARG")); raw != "" {
		if ratio, err := strconv.ParseFloat(raw, 64); err == nil && ratio >= 0 && ratio <= 1 {
			return trace.ParentBased(trace.TraceIDRatioBased(ratio))
		}
	}
	if strings.EqualFold(strings.TrimSpace(os.Getenv("PANTHEON_ENV")), "production") {
		return trace.ParentBased(trace.TraceIDRatioBased(0.1))
	}
	return trace.AlwaysSample()
}
