import grpc

from . import fingerprint_pb2 as fingerprint__pb2

DESCRIPTOR = grpc.service_names_for_descriptor(
    fingerprint__pb2.DESCRIPTOR,
    'fingerprint'
)


class FingerprintServiceStub(object):
    def __init__(self, channel):
        self.QuerySimilarAudios = channel.unary_unary(
            '/fingerprint.FingerprintService/QuerySimilarAudios',
            request_serializer=fingerprint__pb2.QuerySimilarRequest.SerializeToString,
            response_deserializer=fingerprint__pb2.QuerySimilarResponse.FromString,
        )
        self.GetAudioFingerprint = channel.unary_unary(
            '/fingerprint.FingerprintService/GetAudioFingerprint',
            request_serializer=fingerprint__pb2.GetFingerprintRequest.SerializeToString,
            response_deserializer=fingerprint__pb2.GetFingerprintResponse.FromString,
        )
        self.GetAudioStatus = channel.unary_unary(
            '/fingerprint.FingerprintService/GetAudioStatus',
            request_serializer=fingerprint__pb2.GetStatusRequest.SerializeToString,
            response_deserializer=fingerprint__pb2.GetStatusResponse.FromString,
        )


class FingerprintServiceServicer(object):
    def QuerySimilarAudios(self, request, context):
        context.set_code(grpc.StatusCode.UNIMPLEMENTED)
        context.set_details('Method not implemented!')
        raise NotImplementedError('Method not implemented!')

    def GetAudioFingerprint(self, request, context):
        context.set_code(grpc.StatusCode.UNIMPLEMENTED)
        context.set_details('Method not implemented!')
        raise NotImplementedError('Method not implemented!')

    def GetAudioStatus(self, request, context):
        context.set_code(grpc.StatusCode.UNIMPLEMENTED)
        context.set_details('Method not implemented!')
        raise NotImplementedError('Method not implemented!')


def add_FingerprintServiceServicer_to_server(servicer, server):
    rpc_method_handlers = {
        'QuerySimilarAudios': grpc.unary_unary_rpc_method_handler(
            servicer.QuerySimilarAudios,
            request_deserializer=fingerprint__pb2.QuerySimilarRequest.FromString,
            response_serializer=fingerprint__pb2.QuerySimilarResponse.SerializeToString,
        ),
        'GetAudioFingerprint': grpc.unary_unary_rpc_method_handler(
            servicer.GetAudioFingerprint,
            request_deserializer=fingerprint__pb2.GetFingerprintRequest.FromString,
            response_serializer=fingerprint__pb2.GetFingerprintResponse.SerializeToString,
        ),
        'GetAudioStatus': grpc.unary_unary_rpc_method_handler(
            servicer.GetAudioStatus,
            request_deserializer=fingerprint__pb2.GetStatusRequest.FromString,
            response_serializer=fingerprint__pb2.GetStatusResponse.SerializeToString,
        ),
    }
    generic_handler = grpc.method_handlers_generic_handler(
        'fingerprint.FingerprintService', rpc_method_handlers)
    server.add_generic_rpc_handlers((generic_handler,))


class FingerprintService(object):
    @staticmethod
    def QuerySimilarAudios(request, target, options=(), channel_credentials=None,
                           call_credentials=None, insecure=False, compression=None,
                           wait_for_ready=None, timeout=None, metadata=None):
        del metadata
        if compression is not None:
            raise ValueError('"compression" argument is not supported for single-shot RPCs.')
        channel = grpc.insecure_channel(target, options) if insecure else grpc.secure_channel(target, channel_credentials, options)
        response, call = channel.unary_unary(
            '/fingerprint.FingerprintService/QuerySimilarAudios',
            request_serializer=fingerprint__pb2.QuerySimilarRequest.SerializeToString,
            response_deserializer=fingerprint__pb2.QuerySimilarResponse.FromString,
            _registered_method=True)(
                request,
                metadata,
                timeout,
                wait_for_ready,
                compression,
                credentials=call_credentials)
        return response

    @staticmethod
    def GetAudioFingerprint(request, target, options=(), channel_credentials=None,
                            call_credentials=None, insecure=False, compression=None,
                            wait_for_ready=None, timeout=None, metadata=None):
        del metadata
        if compression is not None:
            raise ValueError('"compression" argument is not supported for single-shot RPCs.')
        channel = grpc.insecure_channel(target, options) if insecure else grpc.secure_channel(target, channel_credentials, options)
        response, call = channel.unary_unary(
            '/fingerprint.FingerprintService/GetAudioFingerprint',
            request_serializer=fingerprint__pb2.GetFingerprintRequest.SerializeToString,
            response_deserializer=fingerprint__pb2.GetFingerprintResponse.FromString,
            _registered_method=True)(
                request,
                metadata,
                timeout,
                wait_for_ready,
                compression,
                credentials=call_credentials)
        return response

    @staticmethod
    def GetAudioStatus(request, target, options=(), channel_credentials=None,
                       call_credentials=None, insecure=False, compression=None,
                       wait_for_ready=None, timeout=None, metadata=None):
        del metadata
        if compression is not None:
            raise ValueError('"compression" argument is not supported for single-shot RPCs.')
        channel = grpc.insecure_channel(target, options) if insecure else grpc.secure_channel(target, channel_credentials, options)
        response, call = channel.unary_unary(
            '/fingerprint.FingerprintService/GetAudioStatus',
            request_serializer=fingerprint__pb2.GetStatusRequest.SerializeToString,
            response_deserializer=fingerprint__pb2.GetStatusResponse.FromString,
            _registered_method=True)(
                request,
                metadata,
                timeout,
                wait_for_ready,
                compression,
                credentials=call_credentials)
        return response
