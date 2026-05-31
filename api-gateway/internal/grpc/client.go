package grpcclient

import (
	"context"
	"fmt"
	"time"

	pb "github.com/audio-fingerprint/api-gateway/proto/go"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

type Client struct {
	conn   *grpc.ClientConn
	client pb.FingerprintServiceClient
}

func NewClient(addr string) (*Client, error) {
	conn, err := grpc.Dial(
		addr,
		grpc.WithTransportCredentials(insecure.NewCredentials()),
		grpc.WithBlock(),
		grpc.WithTimeout(10*time.Second),
	)
	if err != nil {
		return nil, fmt.Errorf("failed to connect to gRPC server: %w", err)
	}

	return &Client{
		conn:   conn,
		client: pb.NewFingerprintServiceClient(conn),
	}, nil
}

func (c *Client) QuerySimilarAudios(ctx context.Context, fingerprint []uint32, threshold float64, limit int32) (*pb.QuerySimilarResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()

	req := &pb.QuerySimilarRequest{
		Fingerprint: fingerprint,
		Threshold:   threshold,
		Limit:       limit,
	}

	resp, err := c.client.QuerySimilarAudios(ctx, req)
	if err != nil {
		return nil, fmt.Errorf("failed to query similar audios: %w", err)
	}

	return resp, nil
}

func (c *Client) GetAudioFingerprint(ctx context.Context, audioID string) (*pb.GetFingerprintResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	req := &pb.GetFingerprintRequest{
		AudioId: audioID,
	}

	resp, err := c.client.GetAudioFingerprint(ctx, req)
	if err != nil {
		return nil, fmt.Errorf("failed to get audio fingerprint: %w", err)
	}

	return resp, nil
}

func (c *Client) GetAudioStatus(ctx context.Context, audioID string) (*pb.GetStatusResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	req := &pb.GetStatusRequest{
		AudioId: audioID,
	}

	resp, err := c.client.GetAudioStatus(ctx, req)
	if err != nil {
		return nil, fmt.Errorf("failed to get audio status: %w", err)
	}

	return resp, nil
}

func (c *Client) Close() error {
	return c.conn.Close()
}
