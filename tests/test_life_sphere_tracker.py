"""
Life Sphere Tracker - Backend API Tests
Tests for: Auth, Spheres, Indicators, Reflections, Telegram, Stats
"""
import pytest
import requests
import os
import uuid

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://lifespheretracker.preview.emergentagent.com')

# Test credentials
TEST_USER = f"test_user_{uuid.uuid4().hex[:8]}"
TEST_PASSWORD = "testpassword123"
TEST_PASSWORD_HINT = "test hint"

# Existing test user
EXISTING_USER = "testuser2"
EXISTING_PASSWORD = "testpassword"


class TestHealthCheck:
    """Health check tests"""
    
    def test_api_root(self):
        """Test API root endpoint"""
        response = requests.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert "Трекер сфер жизни" in data["message"]
        print("✓ API root endpoint working")


class TestAuthentication:
    """Authentication flow tests"""
    
    def test_register_new_user(self):
        """Test user registration with password hint"""
        response = requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": TEST_USER,
            "password": TEST_PASSWORD,
            "password_hint": TEST_PASSWORD_HINT
        })
        assert response.status_code == 200
        data = response.json()
        assert "token" in data
        assert "user" in data
        assert data["user"]["username"] == TEST_USER
        assert "id" in data["user"]
        print(f"✓ User registration successful: {TEST_USER}")
        return data["token"]
    
    def test_register_duplicate_user(self):
        """Test duplicate username rejection"""
        response = requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": EXISTING_USER,
            "password": "anypassword"
        })
        assert response.status_code == 400
        print("✓ Duplicate username correctly rejected")
    
    def test_login_success(self):
        """Test successful login"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        assert response.status_code == 200
        data = response.json()
        assert "token" in data
        assert "user" in data
        assert data["user"]["username"] == EXISTING_USER
        print("✓ Login successful")
        return data["token"]
    
    def test_login_invalid_credentials(self):
        """Test login with wrong password"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": "wrongpassword"
        })
        assert response.status_code == 401
        print("✓ Invalid credentials correctly rejected")
    
    def test_get_password_hint(self):
        """Test password hint retrieval"""
        response = requests.get(f"{BASE_URL}/api/auth/password-hint/{EXISTING_USER}")
        assert response.status_code == 200
        data = response.json()
        assert "hint" in data
        print(f"✓ Password hint retrieved: '{data['hint']}'")
    
    def test_get_password_hint_nonexistent_user(self):
        """Test password hint for non-existent user"""
        response = requests.get(f"{BASE_URL}/api/auth/password-hint/nonexistent_user_xyz")
        assert response.status_code == 404
        print("✓ Non-existent user correctly returns 404")
    
    def test_get_current_user(self):
        """Test getting current user info"""
        # First login
        login_res = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = login_res.json()["token"]
        
        # Get current user
        response = requests.get(
            f"{BASE_URL}/api/auth/me",
            headers={"Authorization": f"Bearer {token}"}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["username"] == EXISTING_USER
        assert "id" in data
        assert "notification_settings" in data
        print("✓ Current user info retrieved")


class TestPasswordReset:
    """Password reset flow tests"""
    
    def test_reset_password(self):
        """Test password reset functionality"""
        # Create a test user first
        test_user = f"reset_test_{uuid.uuid4().hex[:8]}"
        requests.post(f"{BASE_URL}/api/auth/register", json={
            "username": test_user,
            "password": "oldpassword",
            "password_hint": "old hint"
        })
        
        # Reset password
        response = requests.post(f"{BASE_URL}/api/auth/reset-password", json={
            "username": test_user,
            "new_password": "newpassword123",
            "password_hint": "new hint"
        })
        assert response.status_code == 200
        
        # Verify new password works
        login_res = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": test_user,
            "password": "newpassword123"
        })
        assert login_res.status_code == 200
        print("✓ Password reset successful")


class TestSpheresCRUD:
    """Spheres CRUD operations tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_get_spheres(self, auth_headers):
        """Test getting all spheres"""
        response = requests.get(f"{BASE_URL}/api/spheres", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Retrieved {len(data)} spheres")
    
    def test_create_sphere(self, auth_headers):
        """Test creating a new sphere"""
        sphere_name = f"Test Sphere {uuid.uuid4().hex[:6]}"
        response = requests.post(
            f"{BASE_URL}/api/spheres",
            headers=auth_headers,
            json={"name": sphere_name, "order": 99}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == sphere_name
        assert "id" in data
        print(f"✓ Sphere created: {sphere_name}")
        return data["id"]
    
    def test_update_sphere(self, auth_headers):
        """Test updating a sphere"""
        # Create sphere first
        sphere_id = self.test_create_sphere(auth_headers)
        
        # Update it
        new_name = f"Updated Sphere {uuid.uuid4().hex[:6]}"
        response = requests.put(
            f"{BASE_URL}/api/spheres/{sphere_id}",
            headers=auth_headers,
            json={"name": new_name}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == new_name
        print(f"✓ Sphere updated: {new_name}")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/spheres/{sphere_id}", headers=auth_headers)
    
    def test_delete_sphere(self, auth_headers):
        """Test deleting a sphere"""
        # Create sphere first
        sphere_id = self.test_create_sphere(auth_headers)
        
        # Delete it
        response = requests.delete(
            f"{BASE_URL}/api/spheres/{sphere_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        print("✓ Sphere deleted")
    
    def test_toggle_sphere_collapse(self, auth_headers):
        """Test toggling sphere collapse state"""
        # Get existing spheres
        spheres_res = requests.get(f"{BASE_URL}/api/spheres", headers=auth_headers)
        spheres = spheres_res.json()
        
        if spheres:
            sphere = spheres[0]
            current_collapsed = sphere.get("is_collapsed", False)
            
            # Toggle collapse
            response = requests.put(
                f"{BASE_URL}/api/spheres/{sphere['id']}",
                headers=auth_headers,
                json={"is_collapsed": not current_collapsed}
            )
            assert response.status_code == 200
            data = response.json()
            assert data["is_collapsed"] == (not current_collapsed)
            
            # Restore original state
            requests.put(
                f"{BASE_URL}/api/spheres/{sphere['id']}",
                headers=auth_headers,
                json={"is_collapsed": current_collapsed}
            )
            print("✓ Sphere collapse toggle working")


class TestIndicatorsCRUD:
    """Indicators CRUD operations tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    @pytest.fixture
    def test_sphere_id(self, auth_headers):
        """Get or create a test sphere"""
        spheres_res = requests.get(f"{BASE_URL}/api/spheres", headers=auth_headers)
        spheres = spheres_res.json()
        if spheres:
            return spheres[0]["id"]
        # Create one if none exist
        create_res = requests.post(
            f"{BASE_URL}/api/spheres",
            headers=auth_headers,
            json={"name": "Test Sphere", "order": 0}
        )
        return create_res.json()["id"]
    
    def test_get_indicators(self, auth_headers):
        """Test getting all indicators"""
        response = requests.get(f"{BASE_URL}/api/indicators", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        # Check indicator structure
        if data:
            ind = data[0]
            assert "id" in ind
            assert "name" in ind
            assert "status" in ind
            assert "progress_text" in ind
            assert "daily_rate" in ind
        print(f"✓ Retrieved {len(data)} indicators")
    
    def test_create_indicator(self, auth_headers, test_sphere_id):
        """Test creating a new indicator"""
        indicator_name = f"Test Indicator {uuid.uuid4().hex[:6]}"
        response = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": indicator_name,
                "sphere_id": test_sphere_id,
                "note": "Test note",
                "unit": "Штуки",
                "yearly_goal": 100,
                "goal_period": "year",
                "quick_steps": [0.1, 0.5, 1, 5, 10],
                "order": 99
            }
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == indicator_name
        assert data["unit"] == "Штуки"
        assert data["yearly_goal"] == 100
        assert "status" in data
        assert "progress_text" in data
        print(f"✓ Indicator created: {indicator_name}")
        return data["id"]
    
    def test_create_indicator_with_custom_period(self, auth_headers, test_sphere_id):
        """Test creating indicator with custom goal period"""
        indicator_name = f"Custom Period Indicator {uuid.uuid4().hex[:6]}"
        response = requests.post(
            f"{BASE_URL}/api/indicators",
            headers=auth_headers,
            json={
                "name": indicator_name,
                "sphere_id": test_sphere_id,
                "unit": "Дни",
                "yearly_goal": 30,
                "goal_period": "month",
                "quick_steps": [1, 2, 3],
                "order": 99
            }
        )
        assert response.status_code == 200
        data = response.json()
        assert data["goal_period"] == "month"
        print(f"✓ Indicator with custom period created")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/indicators/{data['id']}", headers=auth_headers)
    
    def test_quick_add(self, auth_headers, test_sphere_id):
        """Test quick add functionality"""
        # Create indicator
        indicator_id = self.test_create_indicator(auth_headers, test_sphere_id)
        
        # Quick add value
        response = requests.post(
            f"{BASE_URL}/api/indicators/{indicator_id}/quick-add",
            headers=auth_headers,
            json={"value": 5}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["accumulated_value"] == 5
        
        # Add more
        response = requests.post(
            f"{BASE_URL}/api/indicators/{indicator_id}/quick-add",
            headers=auth_headers,
            json={"value": 3.5}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["accumulated_value"] == 8.5
        print("✓ Quick add working correctly")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/indicators/{indicator_id}", headers=auth_headers)
    
    def test_manual_value_update(self, auth_headers, test_sphere_id):
        """Test manual value update (replace)"""
        # Create indicator
        indicator_id = self.test_create_indicator(auth_headers, test_sphere_id)
        
        # Set value directly
        response = requests.put(
            f"{BASE_URL}/api/indicators/{indicator_id}",
            headers=auth_headers,
            json={"accumulated_value": 50}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["accumulated_value"] == 50
        print("✓ Manual value update working")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/indicators/{indicator_id}", headers=auth_headers)
    
    def test_update_indicator_settings(self, auth_headers, test_sphere_id):
        """Test updating indicator settings"""
        # Create indicator
        indicator_id = self.test_create_indicator(auth_headers, test_sphere_id)
        
        # Update settings
        response = requests.put(
            f"{BASE_URL}/api/indicators/{indicator_id}",
            headers=auth_headers,
            json={
                "name": "Updated Name",
                "unit": "Часы",
                "yearly_goal": 200,
                "quick_steps": [1, 2, 3, 4, 5]
            }
        )
        assert response.status_code == 200
        data = response.json()
        assert data["name"] == "Updated Name"
        assert data["unit"] == "Часы"
        assert data["yearly_goal"] == 200
        assert data["quick_steps"] == [1, 2, 3, 4, 5]
        print("✓ Indicator settings update working")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/indicators/{indicator_id}", headers=auth_headers)
    
    def test_delete_indicator(self, auth_headers, test_sphere_id):
        """Test deleting an indicator"""
        # Create indicator
        indicator_id = self.test_create_indicator(auth_headers, test_sphere_id)
        
        # Delete it
        response = requests.delete(
            f"{BASE_URL}/api/indicators/{indicator_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        
        # Verify deletion
        get_res = requests.get(
            f"{BASE_URL}/api/indicators/{indicator_id}",
            headers=auth_headers
        )
        assert get_res.status_code == 404
        print("✓ Indicator deleted")


class TestReflections:
    """Reflections CRUD tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    @pytest.fixture
    def test_indicator_id(self, auth_headers):
        """Get an existing indicator ID"""
        indicators_res = requests.get(f"{BASE_URL}/api/indicators", headers=auth_headers)
        indicators = indicators_res.json()
        if indicators:
            return indicators[0]["id"]
        return None
    
    def test_create_reflection(self, auth_headers, test_indicator_id):
        """Test creating a reflection"""
        if not test_indicator_id:
            pytest.skip("No indicators available")
        
        response = requests.post(
            f"{BASE_URL}/api/reflections",
            headers=auth_headers,
            json={
                "indicator_id": test_indicator_id,
                "text": "Test reflection text",
                "decision_made": False
            }
        )
        assert response.status_code == 200
        data = response.json()
        assert data["text"] == "Test reflection text"
        assert data["decision_made"] == False
        assert "id" in data
        assert "created_at" in data
        print("✓ Reflection created")
        return data["id"]
    
    def test_get_reflections(self, auth_headers, test_indicator_id):
        """Test getting reflections"""
        response = requests.get(
            f"{BASE_URL}/api/reflections?indicator_id={test_indicator_id}",
            headers=auth_headers
        )
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Retrieved {len(data)} reflections")
    
    def test_toggle_decision_made(self, auth_headers, test_indicator_id):
        """Test toggling decision_made status"""
        if not test_indicator_id:
            pytest.skip("No indicators available")
        
        # Create reflection
        reflection_id = self.test_create_reflection(auth_headers, test_indicator_id)
        
        # Toggle decision_made
        response = requests.put(
            f"{BASE_URL}/api/reflections/{reflection_id}",
            headers=auth_headers,
            json={"decision_made": True}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["decision_made"] == True
        print("✓ Decision made toggle working")
        
        # Cleanup
        requests.delete(f"{BASE_URL}/api/reflections/{reflection_id}", headers=auth_headers)


class TestStats:
    """Stats endpoint tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_get_stats_day(self, auth_headers):
        """Test getting stats for day period"""
        response = requests.get(f"{BASE_URL}/api/stats?period=day", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "total" in data
        assert "green" in data
        assert "yellow" in data
        assert "red" in data
        assert "blue" in data
        assert "period_passed" in data
        assert "period_total" in data
        print(f"✓ Stats (day): total={data['total']}, green={data['green']}, yellow={data['yellow']}, red={data['red']}, blue={data['blue']}")
    
    def test_get_stats_week(self, auth_headers):
        """Test getting stats for week period"""
        response = requests.get(f"{BASE_URL}/api/stats?period=week", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["period"] == "week"
        assert data["period_total"] == 7
        print(f"✓ Stats (week): passed={data['period_passed']}/{data['period_total']}")
    
    def test_get_stats_month(self, auth_headers):
        """Test getting stats for month period"""
        response = requests.get(f"{BASE_URL}/api/stats?period=month", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["period"] == "month"
        print(f"✓ Stats (month): passed={data['period_passed']}/{data['period_total']}")
    
    def test_get_stats_quarter(self, auth_headers):
        """Test getting stats for quarter period"""
        response = requests.get(f"{BASE_URL}/api/stats?period=quarter", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["period"] == "quarter"
        print(f"✓ Stats (quarter): passed={data['period_passed']}/{data['period_total']}")


class TestNotificationSettings:
    """Notification settings tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_get_notification_settings(self, auth_headers):
        """Test getting notification settings"""
        response = requests.get(f"{BASE_URL}/api/notification-settings", headers=auth_headers)
        assert response.status_code == 200
        data = response.json()
        assert "enabled" in data
        assert "times" in data
        assert "statuses" in data
        print(f"✓ Notification settings: enabled={data['enabled']}, times={data['times']}, statuses={data['statuses']}")
    
    def test_update_notification_settings(self, auth_headers):
        """Test updating notification settings"""
        # Get current settings
        current_res = requests.get(f"{BASE_URL}/api/notification-settings", headers=auth_headers)
        current = current_res.json()
        
        # Update settings
        new_settings = {
            "enabled": True,
            "times": ["09:00", "14:00", "20:00"],
            "statuses": ["red", "yellow"]
        }
        response = requests.put(
            f"{BASE_URL}/api/notification-settings",
            headers=auth_headers,
            json=new_settings
        )
        assert response.status_code == 200
        data = response.json()
        assert data["notification_settings"]["times"] == ["09:00", "14:00", "20:00"]
        assert data["notification_settings"]["statuses"] == ["red", "yellow"]
        print("✓ Notification settings updated")
        
        # Restore original settings
        requests.put(
            f"{BASE_URL}/api/notification-settings",
            headers=auth_headers,
            json=current
        )


class TestTelegram:
    """Telegram integration tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_connect_telegram(self, auth_headers):
        """Test connecting Telegram"""
        response = requests.post(
            f"{BASE_URL}/api/telegram/connect",
            headers=auth_headers,
            json={"chat_id": "123456789"}
        )
        assert response.status_code == 200
        data = response.json()
        assert data["chat_id"] == "123456789"
        print("✓ Telegram connect endpoint working")
    
    def test_disconnect_telegram(self, auth_headers):
        """Test disconnecting Telegram"""
        response = requests.delete(
            f"{BASE_URL}/api/telegram/disconnect",
            headers=auth_headers
        )
        assert response.status_code == 200
        print("✓ Telegram disconnect endpoint working")


class TestInstructionsSeen:
    """Instructions seen flag tests"""
    
    @pytest.fixture
    def auth_headers(self):
        """Get authentication headers"""
        response = requests.post(f"{BASE_URL}/api/auth/login", json={
            "username": EXISTING_USER,
            "password": EXISTING_PASSWORD
        })
        token = response.json()["token"]
        return {"Authorization": f"Bearer {token}"}
    
    def test_mark_instructions_seen(self, auth_headers):
        """Test marking instructions as seen"""
        response = requests.post(
            f"{BASE_URL}/api/auth/mark-instructions-seen",
            headers=auth_headers
        )
        assert response.status_code == 200
        print("✓ Mark instructions seen endpoint working")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
