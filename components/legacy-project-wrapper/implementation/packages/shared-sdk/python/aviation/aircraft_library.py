"""Typed private image-review operations through an authenticated transport.

Transport paths are relative to /api/aircraft-library. The transport must enforce
the library Bearer credential, no-store responses, bounded bodies and no redirects.
No credential, provider or model is inferred from a PDF. Jobs are never polled here.
"""

from typing import Any, Literal, NotRequired, Protocol, TypedDict
import re


class OCRIdentity(TypedDict):
    expected_sha256: str
    expected_index_identity: str


class OCRSelection(TypedDict):
    page: int
    fragment_id: str


class OCRPreviewRequest(OCRIdentity):
    pages: list[int]
    mode: Literal["normal", "sparse", "table", "words"]


class OCRApplyRequest(OCRIdentity):
    preview_id: str
    preview_integrity_sha256: str
    selections: list[OCRSelection]
    reviewer: str
    attest_matches_image: Literal[True]


class TranscriptionBoldSpan(TypedDict):
    """Half-open Unicode code-point range in unchanged literal transcription text."""

    start: int
    end: int
    text: str


class TranscriptionPresentation(TypedDict):
    bold_spans: list[TranscriptionBoldSpan]
    attest_matches_image: Literal[True]


class TranscriptionRequest(OCRIdentity):
    preview_id: str
    preview_integrity_sha256: str
    page: int
    image_sha256: str
    text: str
    presentation: NotRequired[TranscriptionPresentation]
    reviewer: str
    attest_matches_image: Literal[True]


class TranscriptionProvenance(TypedDict):
    id: str
    preview_id: str
    page: int
    image_sha256: str
    source_sha256: str
    source_metadata: dict[str, Any]
    reviewer: str
    created_at: str
    integrity_sha256: str
    image_url: str
    presentation: NotRequired[TranscriptionPresentation | None]


class SourceUseReview(OCRIdentity):
    preview_id: str
    preview_integrity_sha256: str
    page: int
    image_sha256: str
    action: Literal["restrict", "release"]
    reason: Literal[
        "layout_relationships_unavailable", "native_text_inaccurate", "original_text_reviewed"
    ]
    reviewer: str
    attest_matches_image: Literal[True]


class SourceLimitRecord(TypedDict):
    id: str
    document_id: str
    page: int
    preview_id: str
    preview_integrity_sha256: str
    image_sha256: str
    image_url: str
    source_sha256: str
    source_metadata: dict[str, Any]
    action: Literal["restrict", "release"]
    reason: Literal[
        "layout_relationships_unavailable", "native_text_inaccurate", "original_text_reviewed"
    ]
    reviewer: str
    attest_matches_image: Literal[True]
    job_id: str
    created_at: str
    integrity_sha256: str
    previous_review_id: str | None
    before_index_identity: str
    after_index_identity: str
    current: bool
    active: bool


class SourceLimitHistory(TypedDict):
    items: list[SourceLimitRecord]
    total: int
    offset: int
    limit: int
    next_offset: int | None


class PageTranscription(TranscriptionProvenance):
    document_id: str
    preview_integrity_sha256: str
    label: str
    offset: int
    passage_id: int
    job_id: str
    text: str
    attest_matches_image: Literal[True]
    method: Literal["operator_transcription"]
    before_index_identity: str
    after_index_identity: str
    active: bool
    source_current: bool


class OCRFragment(TypedDict):
    id: str
    text: str
    offset: int
    bbox: list[int]
    confidence: float


class OCRContext(TypedDict):
    document_id: str
    source_sha256: str
    index_identity: str
    source_metadata: dict[str, Any]
    page_count: int
    modes: list[Literal["normal", "sparse", "table", "words"]]
    max_pages: int


class OCRPreprocessing(TypedDict):
    method: Literal["straight-rules-v1"]
    dark_threshold: Literal[100]
    horizontal_min_run: int
    vertical_min_run: int


class OCRPage(TypedDict):
    page: int
    label: str
    width: int
    height: int
    fragments: list[OCRFragment]
    error: str | None
    image_sha256: str
    ocr_input_sha256: NotRequired[str | None]
    ocr_preprocessing: NotRequired[OCRPreprocessing | None]


class OCRPreview(TypedDict):
    id: str
    document_id: str
    source_sha256: str
    source_metadata: dict[str, Any]
    index_identity: str
    integrity_sha256: str
    source_current: bool
    engine_version: str
    mode: Literal["normal", "sparse", "table", "words"]
    approved: Literal[False]
    status: Literal["preview", "partial"]
    pages: list[OCRPage]


class OCRReviewedFragment(OCRFragment):
    page: int
    label: str
    passage_id: int


class OCRReview(TypedDict):
    id: str
    document_id: str
    preview_id: str
    source_sha256: str
    reviewer: str
    created_at: str
    active: bool
    source_current: bool
    fragments: list[OCRReviewedFragment]


class OCRJob(TypedDict):
    id: str
    state: Literal["queued", "running", "completed", "failed"]
    error: str | None
    result: dict[str, Any] | None


class OCRHistory(TypedDict):
    items: list[dict[str, str]]
    next_offset: int | None


class LibraryTransport(Protocol):
    def __call__(
        self, path: str, *, method: str = "GET", json: Any = None, binary: bool = False
    ) -> Any: ...


def _id(value: str) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z0-9_]{1,100}", value):
        raise ValueError("Invalid library identifier")
    return value


class AircraftLibraryOCRClient:
    def __init__(self, transport: LibraryTransport):
        self._request = transport

    def context(self, document: str) -> OCRContext:
        return self._request(f"/documents/{_id(document)}/ocr")

    def queue_preview(self, document: str, value: OCRPreviewRequest) -> OCRJob:
        return self._request(f"/documents/{_id(document)}/ocr-previews", method="POST", json=value)

    def preview(self, document: str, preview: str) -> OCRPreview:
        return self._request(f"/documents/{_id(document)}/ocr-previews/{_id(preview)}")

    def image(self, document: str, preview: str, page: int) -> bytes:
        if type(page) is not int or not 1 <= page <= 1500:
            raise ValueError("Invalid physical page")
        return self._request(
            f"/documents/{_id(document)}/ocr-previews/{_id(preview)}/pages/{page}.png", binary=True
        )

    def apply(self, document: str, value: OCRApplyRequest) -> OCRJob:
        return self._request(f"/documents/{_id(document)}/ocr-reviews", method="POST", json=value)

    def review(self, document: str, review: str) -> OCRReview:
        return self._request(f"/documents/{_id(document)}/ocr-reviews/{_id(review)}")

    def embed(self, document: str, review: str, value: OCRIdentity) -> OCRJob:
        return self._request(
            f"/documents/{_id(document)}/ocr-reviews/{_id(review)}/embeddings",
            method="POST",
            json=value,
        )

    def history(
        self, document: str, kind: Literal["ocr-previews", "ocr-reviews"], offset: int = 0
    ) -> OCRHistory:
        if (
            kind not in {"ocr-previews", "ocr-reviews"}
            or type(offset) is not int
            or not 0 <= offset <= 1_000_000
        ):
            raise ValueError("Invalid OCR history page")
        return self._request(f"/documents/{_id(document)}/{kind}?limit=20&offset={offset}")

    def job(self, job: str) -> OCRJob:
        return self._request(f"/jobs/{_id(job)}")

    def transcribe(self, document: str, value: TranscriptionRequest) -> OCRJob:
        return self._request(
            f"/documents/{_id(document)}/transcriptions", method="POST", json=value
        )

    def transcription(self, document: str, review: str) -> PageTranscription:
        return self._request(f"/documents/{_id(document)}/transcriptions/{_id(review)}")

    def transcriptions(self, document: str, offset: int = 0) -> OCRHistory:
        if type(offset) is not int or not 0 <= offset <= 1_000_000:
            raise ValueError("Invalid transcription history page")
        return self._request(f"/documents/{_id(document)}/transcriptions?limit=20&offset={offset}")

    def embed_transcription(self, document: str, review: str, value: OCRIdentity) -> OCRJob:
        return self._request(
            f"/documents/{_id(document)}/transcriptions/{_id(review)}/embeddings",
            method="POST",
            json=value,
        )

    def review_source_use(self, document: str, value: SourceUseReview) -> OCRJob:
        return self._request(f"/documents/{_id(document)}/source-limits", method="POST", json=value)

    def source_limit(self, document: str, review: str) -> SourceLimitRecord:
        return self._request(f"/documents/{_id(document)}/source-limits/{_id(review)}")

    def source_limits(self, document: str, offset: int = 0) -> SourceLimitHistory:
        if type(offset) is not int or not 0 <= offset <= 1_000_000:
            raise ValueError("Invalid source-limit history page")
        return self._request(f"/documents/{_id(document)}/source-limits?limit=20&offset={offset}")

from .weight_balance_client import (WeightBalanceCatalogClient, WBReviewReference, WBReviewCandidate, WBReviewMetadata, WBReviewReceipt, WBReviewPage)

# Cohort wire types are available through the owning library SDK boundary.
from .weight_balance_client import WBCohortPreview, WBCohortStatistics, WBCohortCondition, WBCohortContributor, WBCohortDates, WBCohortReference, WBCohortAlias, WBCohortExclusion, WBCohortRecordAdmission, WBCohortSourceAdmission

from .weight_balance_calculation import WBCalculationRequest,WBCalculationReport

from .weight_balance_calculation import WBMissionSearchRequest,WBMissionSearchPage

from .weight_balance_calculation import WBSourceDiscoveryInput,WBSourceDiscoveryJobRequest,WBSourceDiscoveryPlan,WBSourceDiscoveryJob,WBSourceDiscoveryJobPage

from .weight_balance_calculation import WBCandidatePreviewRequest,WBCandidatePreview


class AircraftEquipmentClient:
    """Caller supplies authenticated transport relative to /api/aircraft-library."""

    def __init__(self, transport):
        self._request = transport

    @staticmethod
    def _path(registration):
        normalized = registration.strip().upper()
        if not re.fullmatch(r"[A-Z0-9][A-Z0-9-]{0,11}", normalized):
            raise ValueError("Invalid aircraft registration")
        return f"/equipment/{normalized}"

    def get(self, registration):
        return self._request(self._path(registration))

    def put(self, registration, inventory, expected_revision):
        return self._request(
            self._path(registration),
            method="PUT",
            json={"inventory": inventory, "expected_revision": expected_revision},
        )
