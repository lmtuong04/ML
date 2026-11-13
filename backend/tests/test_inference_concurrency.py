"""No weights required: test serialization and responsiveness of the API inference boundary."""
import asyncio
import io
import sys
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
import app as api
from fastapi import HTTPException, UploadFile
from starlette.datastructures import Headers
from PIL import Image


class InferenceConcurrencyTests(unittest.IsolatedAsyncioTestCase):
    def test_rejects_busy_model_and_recovers_after_error(self):
        with patch.object(api, 'pipeline', SimpleNamespace(predict=lambda _, **kw: (_ for _ in ()).throw(ValueError('bad')))):
            api._inference_lock.acquire()
            try:
                with self.assertRaises(HTTPException) as caught:
                    api.run_prediction(None)
                self.assertEqual(caught.exception.status_code, 503)
            finally:
                api._inference_lock.release()
            with self.assertRaises(ValueError):
                api.run_prediction(None)
            self.assertFalse(api._inference_lock.locked())

    def test_model_not_ready(self):
        with patch.object(api, 'pipeline', None):
            with self.assertRaises(HTTPException) as caught:
                api.run_prediction(None)
            self.assertEqual(caught.exception.status_code, 503)

    async def test_predict_does_not_block_event_loop(self):
        entered = threading.Event()
        finished = threading.Event()
        result = SimpleNamespace(total_signs=0, has_warning=False, highest_level=0, highest_level_name='Thông tin', signs=[])

        calls = []

        def slow_predict(_, augment=False):
            calls.append(augment)
            entered.set()
            time.sleep(0.3)
            finished.set()
            return result

        data = io.BytesIO()
        Image.new('RGB', (8, 8)).save(data, format='JPEG')
        data.seek(0)
        file = UploadFile(data, filename='frame.jpg', headers=Headers({'content-type': 'image/jpeg'}))
        with patch.object(api, 'pipeline', SimpleNamespace(predict=slow_predict)):
            task = asyncio.create_task(api.predict(file))
            for _ in range(100):
                if entered.is_set():
                    break
                await asyncio.sleep(0.005)
            self.assertTrue(entered.is_set())
            self.assertFalse(finished.is_set(), 'Inference blocked the event loop')
            self.assertTrue(api.health()['model_loaded'])
            self.assertEqual((await task)['total_signs'], 0)
            self.assertEqual(calls, [False])  # webcam/mặc định: không bật TTA


if __name__ == '__main__':
    unittest.main()
