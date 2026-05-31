package fingerprint

import (
	context "context"
	grpc "google.golang.org/grpc"
	codes "google.golang.org/grpc/codes"
	status "google.golang.org/grpc/status"
)

const (
	FingerprintService_QuerySimilarAudios_FullMethodName = "/fingerprint.FingerprintService/QuerySimilarAudios"
	FingerprintService_GetAudioFingerprint_FullMethodName = "/fingerprint.FingerprintService/GetAudioFingerprint"
	FingerprintService_GetAudioStatus_FullMethodName = "/fingerprint.FingerprintService/GetAudioStatus"
)

type FingerprintServiceClient interface {
	QuerySimilarAudios(ctx context.Context, in *QuerySimilarRequest, opts ...grpc.CallOption) (*QuerySimilarResponse, error)
	GetAudioFingerprint(ctx context.Context, in *GetFingerprintRequest, opts ...grpc.CallOption) (*GetFingerprintResponse, error)
	GetAudioStatus(ctx context.Context, in *GetStatusRequest, opts ...grpc.CallOption) (*GetStatusResponse, error)
}

type fingerprintServiceClient struct {
	cc grpc.ClientConnInterface
}

func NewFingerprintServiceClient(cc grpc.ClientConnInterface) FingerprintServiceClient {
	return &fingerprintServiceClient{cc}
}

func (c *fingerprintServiceClient) QuerySimilarAudios(ctx context.Context, in *QuerySimilarRequest, opts ...grpc.CallOption) (*QuerySimilarResponse, error) {
	out := new(QuerySimilarResponse)
	err := c.cc.Invoke(ctx, FingerprintService_QuerySimilarAudios_FullMethodName, in, out, opts...)
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (c *fingerprintServiceClient) GetAudioFingerprint(ctx context.Context, in *GetFingerprintRequest, opts ...grpc.CallOption) (*GetFingerprintResponse, error) {
	out := new(GetFingerprintResponse)
	err := c.cc.Invoke(ctx, FingerprintService_GetAudioFingerprint_FullMethodName, in, out, opts...)
	if err != nil {
		return nil, err
	}
	return out, nil
}

func (c *fingerprintServiceClient) GetAudioStatus(ctx context.Context, in *GetStatusRequest, opts ...grpc.CallOption) (*GetStatusResponse, error) {
	out := new(GetStatusResponse)
	err := c.cc.Invoke(ctx, FingerprintService_GetAudioStatus_FullMethodName, in, out, opts...)
	if err != nil {
		return nil, err
	}
	return out, nil
}

type FingerprintServiceServer interface {
	QuerySimilarAudios(context.Context, *QuerySimilarRequest) (*QuerySimilarResponse, error)
	GetAudioFingerprint(context.Context, *GetFingerprintRequest) (*GetFingerprintResponse, error)
	GetAudioStatus(context.Context, *GetStatusRequest) (*GetStatusResponse, error)
}

type UnimplementedFingerprintServiceServer struct {
}

func (UnimplementedFingerprintServiceServer) QuerySimilarAudios(context.Context, *QuerySimilarRequest) (*QuerySimilarResponse, error) {
	return nil, status.Errorf(codes.Unimplemented, "method QuerySimilarAudios not implemented")
}
func (UnimplementedFingerprintServiceServer) GetAudioFingerprint(context.Context, *GetFingerprintRequest) (*GetFingerprintResponse, error) {
	return nil, status.Errorf(codes.Unimplemented, "method GetAudioFingerprint not implemented")
}
func (UnimplementedFingerprintServiceServer) GetAudioStatus(context.Context, *GetStatusRequest) (*GetStatusResponse, error) {
	return nil, status.Errorf(codes.Unimplemented, "method GetAudioStatus not implemented")
}

type UnsafeFingerprintServiceServer interface {
	mustEmbedUnimplementedFingerprintServiceServer()
}

func RegisterFingerprintServiceServer(s grpc.ServiceRegistrar, srv FingerprintServiceServer) {
	s.RegisterService(&FingerprintService_ServiceDesc, srv)
}

func _FingerprintService_QuerySimilarAudios_Handler(srv interface{}, ctx context.Context, dec func(interface{}) error, interceptor grpc.UnaryServerInterceptor) (interface{}, error) {
	in := new(QuerySimilarRequest)
	if err := dec(in); err != nil {
		return nil, err
	}
	if interceptor == nil {
		return srv.(FingerprintServiceServer).QuerySimilarAudios(ctx, in)
	}
	info := &grpc.UnaryServerInfo{
		Server:     srv,
		FullMethod: FingerprintService_QuerySimilarAudios_FullMethodName,
	}
	handler := func(ctx context.Context, req interface{}) (interface{}, error) {
		return srv.(FingerprintServiceServer).QuerySimilarAudios(ctx, req.(*QuerySimilarRequest))
	}
	return interceptor(ctx, in, info, handler)
}

func _FingerprintService_GetAudioFingerprint_Handler(srv interface{}, ctx context.Context, dec func(interface{}) error, interceptor grpc.UnaryServerInterceptor) (interface{}, error) {
	in := new(GetFingerprintRequest)
	if err := dec(in); err != nil {
		return nil, err
	}
	if interceptor == nil {
		return srv.(FingerprintServiceServer).GetAudioFingerprint(ctx, in)
	}
	info := &grpc.UnaryServerInfo{
		Server:     srv,
		FullMethod: FingerprintService_GetAudioFingerprint_FullMethodName,
	}
	handler := func(ctx context.Context, req interface{}) (interface{}, error) {
		return srv.(FingerprintServiceServer).GetAudioFingerprint(ctx, req.(*GetFingerprintRequest))
	}
	return interceptor(ctx, in, info, handler)
}

func _FingerprintService_GetAudioStatus_Handler(srv interface{}, ctx context.Context, dec func(interface{}) error, interceptor grpc.UnaryServerInterceptor) (interface{}, error) {
	in := new(GetStatusRequest)
	if err := dec(in); err != nil {
		return nil, err
	}
	if interceptor == nil {
		return srv.(FingerprintServiceServer).GetAudioStatus(ctx, in)
	}
	info := &grpc.UnaryServerInfo{
		Server:     srv,
		FullMethod: FingerprintService_GetAudioStatus_FullMethodName,
	}
	handler := func(ctx context.Context, req interface{}) (interface{}, error) {
		return srv.(FingerprintServiceServer).GetAudioStatus(ctx, req.(*GetStatusRequest))
	}
	return interceptor(ctx, in, info, handler)
}

var FingerprintService_ServiceDesc = grpc.ServiceDesc{
	ServiceName: "fingerprint.FingerprintService",
	HandlerType: (*FingerprintServiceServer)(nil),
	Methods: []grpc.MethodDesc{
		{
			MethodName: "QuerySimilarAudios",
			Handler:    _FingerprintService_QuerySimilarAudios_Handler,
		},
		{
			MethodName: "GetAudioFingerprint",
			Handler:    _FingerprintService_GetAudioFingerprint_Handler,
		},
		{
			MethodName: "GetAudioStatus",
			Handler:    _FingerprintService_GetAudioStatus_Handler,
		},
	},
	Streams:  []grpc.StreamDesc{},
	Metadata: "fingerprint.proto",
}
